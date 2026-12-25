import { absent } from './none';
import { call } from './phone';

export default absent({ hasUsageAccess: () => call('usage.access'), getUsageMinutes: (packages: string[], since: number) => call('usage.minutes', packages, since) });
