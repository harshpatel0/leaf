import { useIconPackStore } from '@/data/iconPackStore';
import { useUiStore } from '@/data/uiStore';
import { useLineArtIcon } from '@/hooks/useLineArtIcon';

/**
 * Resolves the icon to render for `packageName` according to the user's chosen
 * icon source (system / line-art / icon packs), falling back to the system icon
 * when none of the chosen packs covers this app.
 */
export function useResolvedAppIcon(packageName: string, systemIconUri: string | null): string | null {
  const iconSource = useUiStore((state) => state.iconSource);
  const packIcon = useIconPackStore((state) => (iconSource === 'iconpack' ? state.iconsByPackage[packageName] : undefined));
  const lineArtBase64 = useLineArtIcon(iconSource === 'lineart' ? packageName : null);

  switch (iconSource) {
    case 'lineart':
      return lineArtBase64 ? `data:image/png;base64,${lineArtBase64}` : systemIconUri;
    case 'iconpack':
      return packIcon ?? systemIconUri;
    case 'system':
    default:
      return systemIconUri;
  }
}
