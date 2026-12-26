import { useAssistantStore } from '@/assistant/store';
import { useUiStore } from '@/data/uiStore';
import type { Shot } from '@/showcase/Camera';
import {
  AssistantScene,
  CloseScene,
  DrawersScene,
  FolderScene,
  GlanceScene,
  HomeScene,
  JumpScene,
  LiveScene,
  LockScene,
  PauseScene,
  PullScene,
  RootScene,
  ShadeScene,
  StripScene,
  TuckScene,
} from '@/showcase/scenes';

/** What Settings can act out on its small phone. Each follows the setting itself, so changing it changes the demo. */
export type DemoId =
  | 'home'
  | 'drawers'
  | 'close'
  | 'folder'
  | 'tuck'
  | 'lock'
  | 'strip'
  | 'jump'
  | 'compact'
  | 'shade'
  | 'live'
  | 'glance'
  | 'pull'
  | 'assistant'
  | 'pause';

interface Demo {
  /** Where the camera sits: on the part of the screen it's about. */
  shot: Shot;
  Scene: (props: { playing: boolean }) => React.ReactNode;
}

function Home() {
  const vertical = useUiStore((state) => state.drawerVertical);
  const horizontal = useUiStore((state) => state.drawerHorizontal);
  const drawers = useUiStore((state) => state.useDrawers);
  return <HomeScene vertical={vertical} horizontal={horizontal} drawers={drawers} />;
}

function Drawers({ playing }: { playing: boolean }) {
  const on = useUiStore((state) => state.useDrawers);
  return on ? <DrawersScene playing={playing} /> : <HomeScene drawers={false} />;
}

function Close({ playing }: { playing: boolean }) {
  const on = useUiStore((state) => state.closeAnimation);
  return <CloseScene playing={playing} on={on} />;
}

function Folder({ playing }: { playing: boolean }) {
  const way = useUiStore((state) => state.folderOpen);
  return <FolderScene playing={playing} way={way} />;
}

function Tuck({ playing }: { playing: boolean }) {
  const on = useUiStore((state) => state.hidePinnedTiles);
  return <TuckScene playing={playing} on={on} />;
}

function StripDemo({ playing }: { playing: boolean }) {
  const everywhere = useUiStore((state) => state.pinnedStripOnRoot);
  const slim = useUiStore((state) => state.slimPinned);
  return <StripScene playing={playing} everywhere={everywhere} slim={slim} />;
}

function Jump({ playing }: { playing: boolean }) {
  const strips = useUiStore((state) => state.jumpPinnedLook);
  return <JumpScene playing={playing} strips={strips} />;
}

function Compact() {
  const compact = useUiStore((state) => state.compactCards);
  return <RootScene compact={compact} />;
}

function Shade({ playing }: { playing: boolean }) {
  const on = useUiStore((state) => state.ownLiveUpdates);
  return <ShadeScene playing={playing} on={on} />;
}

function Live({ playing }: { playing: boolean }) {
  const on = useUiStore((state) => state.autoPinLive);
  return <LiveScene playing={playing} on={on} />;
}

function Glance({ playing }: { playing: boolean }) {
  const on = useUiStore((state) => state.messageStrip);
  return <GlanceScene playing={playing} on={on} />;
}

function Assistant({ playing }: { playing: boolean }) {
  const pull = useAssistantStore((state) => state.pullDownMode !== 'off');
  return <AssistantScene playing={playing} pull={pull} />;
}

const HEAD: Shot = { x: 0.5, y: 0.22, zoom: 1.7 };
const FOOT: Shot = { x: 0.5, y: 0.8, zoom: 1.7 };
const BODY: Shot = { x: 0.5, y: 0.5, zoom: 1.25 };

export const DEMOS: Record<DemoId, Demo> = {
  home: { shot: { x: 0.5, y: 0.8, zoom: 1.45 }, Scene: Home },
  drawers: { shot: { x: 0.5, y: 0.66, zoom: 1.5 }, Scene: Drawers },
  close: { shot: BODY, Scene: Close },
  folder: { shot: { x: 0.5, y: 0.75, zoom: 1.35 }, Scene: Folder },
  tuck: { shot: FOOT, Scene: Tuck },
  lock: { shot: BODY, Scene: LockScene },
  strip: { shot: HEAD, Scene: StripDemo },
  jump: { shot: { x: 0.35, y: 0.45, zoom: 1.55 }, Scene: Jump },
  compact: { shot: { x: 0.5, y: 0.3, zoom: 1.45 }, Scene: Compact },
  shade: { shot: HEAD, Scene: Shade },
  live: { shot: HEAD, Scene: Live },
  glance: { shot: FOOT, Scene: Glance },
  pull: { shot: { x: 0.5, y: 0.3, zoom: 1.45 }, Scene: PullScene },
  assistant: { shot: HEAD, Scene: Assistant },
  pause: { shot: BODY, Scene: PauseScene },
};
