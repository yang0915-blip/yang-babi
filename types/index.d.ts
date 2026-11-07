export type PetState = 'idle' | 'working' | 'waiting' | 'done'

declare module 'claude-code' {
  interface PluginState {
    'yang-babi': {
      petState: PetState
      soundOn: boolean
    }
  }
}
