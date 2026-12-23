// Re-export the native module. On web, it will be resolved to TransTrackModule.web.ts
// and on native platforms to TransTrackModule.ts
export { default } from './src/TransTrackModule';
export * from './src/TransTrackModule.types';
