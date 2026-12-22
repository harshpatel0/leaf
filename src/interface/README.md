# Interface styles

An interface style is a whole way for Leaf to look and lay itself out: **Ratio** (the original) and **Metro**. Each has every theme (Light, Dark, Focus, Sun, Material You, Accent) and remembers its own theme, accent, font and surfaces. Change it in Settings → Interface style, or by holding Leaf on Tiles.

## The pieces

| File | What it holds |
| --- | --- |
| `types.ts` | `InterfaceLook` (plain data: colours, corners, type) and `InterfaceParts` (components). |
| `looks.ts` | Every look. Anything may import it. |
| `registry.tsx` | Every style's components. Only the app shell may import it (routes, `_layout`, sheets, the drag layer): it imports the whole UI, so a page importing it back would be a cycle. |
| `current.ts` | `useLook()`, `currentLook()`, `corner(radius)`. |
| `InterfaceBoundary.tsx` | Remounts the UI when the style changes. Wraps each route and the layers over them. |

## Adding one

1. Add its id to `InterfaceId` in `types.ts`. TypeScript now points at everything missing.
2. Make `src/interface/<id>/look.ts` exporting an `InterfaceLook`, and list it in `looks.ts` (and in `INTERFACE_ORDER`).
3. Make `src/interface/<id>/index.tsx` exporting an `InterfaceParts`, and list it in `registry.tsx`.

`Home` and `Backdrop` are the only parts it must have, and both can be Ratio's. A style that only changes colours, corners and type is one file:

```tsx
export const softParts: InterfaceParts = { ...ratioParts };
```

If its surfaces aren't classic / glass / wallpaper / cutouts, add their names to `SurfaceStyle` in `consts/colors.ts`.

## Keeping the rest of the app style-proof

- `createStyles` (`@/ui/styles`) instead of `StyleSheet.create` for any style with a `borderRadius`; `corner(n)` for a radius worked out inline.
- `Toggle` instead of React Native's `Switch`.
- `useHeadingStyle()` last in the style list of a page, card or sheet title.
- Paint with `Surface` / `useColors`, never a fixed colour. How each material looks is the look's `paint`.
- How a tile looks (its style, its size) belongs to one interface style: Ratio's is `tileSettings` in `tilesStore`, Metro's is in its own store. What's pinned, drawers, names and icons are shared.
- Something only some styles have goes in `features`, and Settings hides its row for the others.
- A home keeps the three pages in their places (`PageId`) and uses `Pager`, `registerDropTarget` and `useAppDragGesture`, so search, Leaf's menu and dragging work in every style.
