import { app, BrowserWindow, Menu, safeStorage } from 'electron'
import path from 'node:path'
import { createWindow, getMainWindow } from './window.js'
import { ZenBridge } from './zen/bridge.js'
import { registerAggregatorIpc } from './ipc.js'
import { BrowserDiscoveryService } from './browser/browser-discovery.js'
import { registerUpdateIpc } from './updates.js'
import { ProviderService } from './providers/provider-service.js'
import type { AggregatorEvent } from '../shared/types.js'
import { ToolRouterSessionManager } from './mcp/tool-router-session-manager.js'
import { createToolRouterControlChannelFromFd, type ToolRouterControlChannel } from './mcp/tool-router-control-channel.js'

app.setName('Multi-AI Aggregator')

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  let aggregator: ZenBridge | null = null
  let providerService: ProviderService | null = null
  let toolRouterSessions: ToolRouterSessionManager | null = null
  let toolRouterControlChannel: ToolRouterControlChannel | null = null
  const browserDiscovery = new BrowserDiscoveryService()
  let quitting = false

  const emit = (event: AggregatorEvent): void => {
    const window = getMainWindow()
    if (!window || window.isDestroyed()) return
    window.webContents.send('aggregator:event', event)
  }

  app.on('second-instance', () => {
    const window = getMainWindow()
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  })

  app
    .whenReady()
    .then(async () => {
      Menu.setApplicationMenu(null)

      toolRouterSessions = new ToolRouterSessionManager()
      if (process.env.DEVKIT_CONTROL_FD === '3') {
        try {
          toolRouterControlChannel = createToolRouterControlChannelFromFd(toolRouterSessions, 3)
          toolRouterControlChannel.start()
        } catch {
          console.error('[tool-router] DevKit control channel could not be initialized.')
        }
      }

      aggregator = new ZenBridge(app.getPath('userData'), emit)
      try {
        await aggregator.start()
      } catch (error) {
        console.error('[aggregator] Zen bridge startup failed:', error)
      }

      providerService = new ProviderService(
        path.join(app.getPath('userData'), 'providers.json'),
        safeStorage,
        (event) => emit(event),
      )
      try {
        await providerService.initialize()
      } catch (error) {
        console.warn('[provider-runtime] Provider configuration could not be fully loaded:', error instanceof Error ? error.message : 'Unknown configuration error.')
      }

      registerAggregatorIpc(
        () => {
          if (!aggregator) throw new Error('Приложение ещё не готово.')
          return aggregator
        },
        browserDiscovery,
        providerService,
      )

      const window = createWindow()

      registerUpdateIpc()

      window.webContents.once('did-finish-load', () => {
        setTimeout(() => {
          if (!window.isDestroyed()) window.focus()
        }, 2500)
      })

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
          createWindow()
        }
      })
    })
    .catch((error: unknown) => {
      console.error('[aggregator] Initialization failed:', error)
    })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', (event) => {
    if (quitting) return
    quitting = true
    event.preventDefault()
    const instance = aggregator
    const sessions = toolRouterSessions
    const controlChannel = toolRouterControlChannel
    void Promise.allSettled([
      instance?.close() ?? Promise.resolve(),
      providerService?.dispose() ?? Promise.resolve(),
      controlChannel?.close() ?? sessions?.closeAll() ?? Promise.resolve(),
    ]).finally(() => app.quit())
  })

  process.on('uncaughtException', (error) => {
    console.error('[main] Uncaught exception:', error)
  })
  process.on('unhandledRejection', (reason) => {
    console.error('[main] Unhandled rejection:', reason)
  })
}
