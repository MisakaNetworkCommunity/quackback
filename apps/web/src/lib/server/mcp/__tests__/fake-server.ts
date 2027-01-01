/**
 * A stand-in for the SDK's `McpServer` that records what a tool module
 * registers, so a test can drive the callback the SDK would have handed it.
 *
 * The registration signatures (`registerTool` / `registerResource`) live here
 * once. When the SDK changes them, this file changes and the tests that read
 * back what they registered stay as they are.
 */
import type { CallToolResult } from '@modelcontextprotocol/server'

export type ToolHandler = (args: Record<string, unknown>, ctx?: unknown) => Promise<CallToolResult>

/** The parts of a tool's registration config these tests read back. */
export interface ToolConfig {
  description?: string
  annotations?: { readOnlyHint?: boolean }
  inputSchema?: { shape: Record<string, unknown> }
  _meta?: Record<string, unknown>
}

export interface RecordedTool {
  name: string
  config: ToolConfig
  handler: ToolHandler
}

export interface RecordedResource {
  name: string
  uri: string
  config: Record<string, unknown>
  read: (uri: URL, variables?: unknown) => unknown
}

/** A tool module's registrar: `registerFileTools`, `registerPostTools`, … */
type Registrar = (server: never, auth: never) => void

interface Recording {
  tools: Map<string, RecordedTool>
  resources: Map<string, RecordedResource>
}

function record(register: Registrar, auth: object): Recording {
  const tools = new Map<string, RecordedTool>()
  const resources = new Map<string, RecordedResource>()
  const server = {
    registerTool(name: string, config: ToolConfig, handler: ToolHandler) {
      tools.set(name, { name, config, handler })
    },
    registerResource(
      name: string,
      uri: string,
      config: Record<string, unknown>,
      read: RecordedResource['read']
    ) {
      resources.set(`${name} ${uri}`, { name, uri, config, read })
    },
  }
  register(server as never, auth as never)
  return { tools, resources }
}

/** Every tool registered, by name. */
export function toolsFrom(register: Registrar, auth: object): Map<string, RecordedTool> {
  return record(register, auth).tools
}

/** The handlers alone, for tests that only call them. */
export function handlersFrom(register: Registrar, auth: object): Map<string, ToolHandler> {
  return new Map([...record(register, auth).tools].map(([name, tool]) => [name, tool.handler]))
}

/** The tool names alone, for tests that check a catalogue or a scope map. */
export function toolNamesFrom(register: Registrar, auth: object): string[] {
  return [...record(register, auth).tools.keys()]
}

/** Every resource registered, keyed by `name uri`. */
export function resourcesFrom(register: Registrar, auth: object): Map<string, RecordedResource> {
  return record(register, auth).resources
}
