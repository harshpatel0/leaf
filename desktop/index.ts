import './ui/web';

import { registerRootComponent } from 'expo';

import { App } from './ui/App';
import { host } from './ui/link/host';
import { ScreenApp } from './ui/screen/ScreenApp';
import { AppsApp } from './ui/tray/AppsApp';
import { TrayApp } from './ui/tray/TrayApp';

// Every window opens the same page. Which it is decides what's on it.
registerRootComponent({ main: App, screen: ScreenApp, tray: TrayApp, apps: AppsApp }[host.window]);
