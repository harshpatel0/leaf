// Re-export the native module. On web, it will be resolved to DeskModule.web.ts
// and on native platforms to DeskModule.ts
export { default } from './src/DeskModule';
export * from './src/DeskModule.types';
