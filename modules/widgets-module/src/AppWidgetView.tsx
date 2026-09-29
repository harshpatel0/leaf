import { requireNativeView } from 'expo';
import type { ComponentType } from 'react';

import type { AppWidgetViewProps } from './WidgetsModule.types';

/** A hosted Android widget. Size it with `style`; the widget adapts to that size. */
const NativeAppWidgetView: ComponentType<AppWidgetViewProps> = requireNativeView('WidgetsModule');

export default NativeAppWidgetView;
