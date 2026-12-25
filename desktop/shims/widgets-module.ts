import { absent, later, nothing } from './none';

export default absent({ listProviders: later([]), addWidget: later(null), deleteWidget: nothing, reconfigureWidget: later(false) });
export const AppWidgetView = () => null;
