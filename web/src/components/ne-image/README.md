# NeImage

Read-only image display component for already-saved images (avatars, logos, detail images, galleries). It takes plain URLs (`string | string[]`) instead of a `NeUploadFile[]` list, so callers do not need to fabricate `uid` / `name` / `status` metadata just to show an image.

Use `NeImageUpload` (from `ne-upload`) when the user can upload, replace, or remove the image. `NeImage` and `NeImageUpload` share the same storage-address resolution and failure fallback rules (`StorageImage`).

## Behavior

- **External URLs** (CDN, object-storage direct links, `/api/frontend/brand-assets/...`) are rendered as-is with no request.
- **Nebula storage download addresses** (`/api/storage/download?fileId=...`) are resolved with the same hook `NeImageUpload` uses:
  - `DIRECT` download location → use its `url` directly.
  - Otherwise → fetch the protected download as a blob through the authenticated request client and render an object URL.
- Each mounted `NeImage` instance resolves its own address independently. There is no shared in-memory cache; browser HTTP caching is governed by the server's `Cache-Control` headers on `/api/storage/download-location` (default 60s) and the preview response (default 300s, with `ETag` revalidation).
- A missing address or a load failure shows `placeholder` (defaults to a generic file icon). Failures stay in the placeholder state until `src` changes.
- Pass an array to `src` to render a gallery. With `preview` enabled the images are wrapped in `Image.PreviewGroup` and open together.

## Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `src` | `string \| string[]` | — | Image address or gallery of addresses. External URLs render directly; Nebula storage download URLs are resolved first. |
| `alt` | `string` | — | Accessible name, used as the image `alt`. For galleries, each image gets `${alt} 1`, `${alt} 2`, ... |
| `preview` | `boolean` | `true` | Whether clicking the image opens the built-in lightbox. |
| `width` | `number` | `96` | Frame width in pixels. |
| `height` | `number` | `width` | Frame height in pixels. |
| `fit` | `'cover' \| 'contain'` | `'contain'` for square, `'cover'` for circle | How the image fills the frame. |
| `shape` | `'square' \| 'circle'` | `'square'` | Frame shape. Circles clip with `overflow: hidden` and default to `cover`. |
| `placeholder` | `ReactNode` | file icon | Content shown when there is no address or loading fails. |
| `resolveStorage` | `boolean` | `true` | Set to `false` to render `src` as-is without resolving Nebula storage addresses (for unauthenticated pages that only use public assets). |
| `className` | `string` | — | Class name on the root element. |
| `style` | `CSSProperties` | — | Inline style on the root element. |

## Examples

### Single image

```tsx
<NeImage src={coverUrl} alt="封面" width={160} height={90} />
```

### Avatar with a fallback

```tsx
<NeImage
  src={user?.avatar}
  alt={user.displayName}
  width={32}
  height={32}
  shape="circle"
  preview={false}
  placeholder={<span>{user.displayName.slice(0, 1)}</span>}
/>
```

### Gallery

```tsx
<NeImage src={imageUrls} alt="商品图片" width={96} />
```

### Public asset without authenticated resolution

```tsx
<NeImage src="/api/frontend/brand-assets/logo" alt="Acme" height={26} width={156} fit="contain" preview={false} resolveStorage={false} />
```
