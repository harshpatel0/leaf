// Re-export the native module. On web, it will be resolved to ShortcutsModule.web.ts
// and on native platforms to ShortcutsModule.ts
export { default } from './src/ShortcutsModule';
export * from './src/ShortcutsModule.types';
