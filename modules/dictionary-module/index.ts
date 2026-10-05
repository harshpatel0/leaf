// Re-export the native module. On web, it will be resolved to DictionaryModule.web.ts
// and on native platforms to DictionaryModule.ts
export { default } from './src/DictionaryModule';
export * from './src/DictionaryModule.types';
