// Re-export the native module. On web, it will be resolved to IconpackModule.web.ts
// and on native platforms to IconpackModule.ts
export { default } from './src/IconpackModule';
export * from './src/IconpackModule.types';
