# NeUpload / NeImageUpload

Nebula file upload components for the web template.

- `NeUpload` — attachment lists (contracts, documents, archives).
- `NeImageUpload` — image slots and galleries (avatar, logo, cover, image list). It uploads through the same logic and renders thumbnails using the shared `StorageImage` primitive from `../ne-image`.

Use `NeImage` from `../ne-image` to **display** an already-saved image. `NeImageUpload` handles upload, replace, removal, and deferred binding to a business record.

## Data flow

`NeImageUpload` only uploads files to the temporary storage area and returns upload tasks. The page saves `taskId` for new files and `removedFileIds` for existing `fileId`s; the backend binds the files during the business save (`applyFileChanges`). The component never submits bytes or a `sourceId` in an upload request.

Two ways to backfill existing files:

1. **Business-supplied locations** — pass `downloadLocations` (same shape as `GET /api/storage/download-location`). This takes priority and issues **no** backfill query.
2. **Business ownership query** — pass `sourceEntity` + `sourceId` (and optionally `sourceType`) and the component calls `getDownloadLocationsBySource`.

When `downloadLocations` or the source triple changes, the component re-seeds its file list. Bump `refreshToken` after a successful save to force a re-seed (for example after replacing a company logo whose source triple did not change).

## Preview behavior

- Thumbnails resolve their address through `useStoragePreviewUrl`:
  - external URLs render directly with no request;
  - `DIRECT` download locations use their signed `url` as-is;
  - otherwise the protected `/api/storage/download` URL is fetched as a blob through the authenticated request client and shown via an object URL.
- Each thumbnail resolves independently; there is no shared in-memory cache. Browser HTTP caching is governed by the server's `Cache-Control` headers on `/api/storage/download-location` (default 60s) and on preview responses (default 300s, with `ETag` revalidation).
- Unbound local uploads (`originFileObj`, no `fileId`/`url`) preview through a local object URL, revoked on unmount.
- If a signed URL expires (load error), the component re-resolves the download location once; if that also fails the placeholder stays.

## Supported props

### NeUpload

| Prop | Type | Description |
| --- | --- | --- |
| `value` | `NeUploadFile[]` | Controlled file list. When provided, the component does not manage internal state. |
| `defaultValue` | `NeUploadFile[]` | Initial file list for uncontrolled usage. Ignored when `value` is set. |
| `maxCount` | `number` | Maximum number of displayed files. Defaults to `1`. When backfill or upload exceeds this limit, only the first `maxCount` items are shown. |
| `replaceable` | `boolean` | Keeps the upload button visible for `maxCount={1}` so selecting a new file replaces the existing one. Use for avatars and single-slot images. |
| `accept` | `string` | HTML file-type filter passed to the browser file picker (e.g. `".pdf,.docx"`). If omitted, the cached upload policy whitelist is used. |
| `disabled` | `boolean` | Disables the upload button and remove actions. |
| `imageAlt` | `string` | Accessible name for image thumbnails. Defaults to the file name. Use the slot name for single-value resources (avatar, logo). |
| `removeLabel` | `(file: NeUploadFile) => string` | Accessible name for the delete button. Defaults to `删除 {name}`. |
| `removable` | `(file: NeUploadFile) => boolean` | Whether to render a delete button for the file. Defaults to all files. Return `false` to hide it (e.g. saved formal files that can only be removed by cancelling a pending change). |
| `removalMode` | `'immediate' \| 'deferred'` | `immediate` (default) calls `deleteFile` right away. `deferred` only records removed `fileId`s and calls `onRemovalChange`; the page submits them on save. With `maxCount={1}`, a replaced saved file is also recorded. |
| `onRemovalChange` | `(fileIds: string[]) => void` | In `deferred` mode, called with the pending removed formal file IDs. Cleared automatically when the component re-seeds after a successful save. |
| `sourceEntity` | `string` | Business entity name used to backfill existing files (e.g. `"contract"`). Requires `sourceId`. |
| `sourceId` | `string` | Business entity ID used to backfill existing files. |
| `sourceType` | `string` | Business slot name for backfill. When empty or whitespace-only, all files for the entity are returned. |
| `uploadText` | `ReactNode` | Custom label for the upload button. Defaults to `"上传附件"` (`"上传图片"` for `NeImageUpload`). Circular image uploads show the plus icon only and use this label as their accessible name (and tooltip). |
| `helperText` | `ReactNode` | Secondary hint text rendered below the file list. |
| `className` | `string` | CSS class name applied to the root container. |
| `style` | `CSSProperties` | Inline styles applied to the root container. |
| `uploadRequest` | `(file: File, onProgress?: (percent: number) => void) => Promise<UploadTaskDetailResp>` | Upload function called for each selected file. `onProgress` reports 0–100; without it the list shows an indeterminate state. If omitted, uploads fail with an error. |
| `downloadLocations` | `readonly StorageDownloadLocation[]` | Business-supplied download locations. Takes priority over the ownership query and seeds the list directly with zero extra requests. `url` is required. |
| `refreshToken` | `unknown` | Change the value to re-seed once more (for example after a save that changed the file but not the source triple). |
| `onBackfillComplete` | `(files: NeUploadFile[], success: boolean) => void` | Called once after each backfill query settles. `success` is `false` when the query failed (the list keeps its previous value). Not called when no query runs. |
| `deleteFile` | `(file: NeUploadFile) => Promise<void>` | Called before removing a file that already has a `fileId` (bound formal file) in `immediate` mode. Unbound upload tasks are cleared locally. A rejection keeps the item and shows the error message. |
| `onChange` | `(files: NeUploadFile[]) => void` | Called with the updated file list after uploads, removals, and backfills. Always receives at most `maxCount` files. |
| `onUploadSuccess` | `(file: NeUploadFile, task: UploadTaskDetailResp) => void` | Called after a file uploads successfully, with the normalized file value and the raw task response. |
| `onUploadError` | `(file: NeUploadFile, error: unknown) => void` | Called when a file upload fails, with the error file value and the thrown error. |
| `onRemove` | `(file: NeUploadFile) => void \| Promise<void>` | Called after a file is removed from the list. A rejected promise is not swallowed: the component shows the error message. |
| `onLimitExceeded` | `(files: File[], maxCount: number) => void` | Called when a user selects more files than remaining slots. When not provided, a default warning message is shown. |

### NeImageUpload

Inherits all `NeUpload` props except `accept` (which defaults to `"image/*"`). Additional props:

| Prop | Type | Description |
| --- | --- | --- |
| `accept` | `string` | File-type filter for the image picker. Defaults to `"image/*"` (or the cached upload policy whitelist when present). |
| `shape` | `'square' \| 'circle'` | Thumbnail border shape. Defaults to `"square"`. For image uploads, `"circle"` also renders the add control as a same-size dashed circle with a plus icon, and a replaceable single image gets a plus overlay so the whole avatar is clickable. |
| `crop` | `{ shape?: 'circle' \| 'rect'; aspect?: number }` | Enables one-at-a-time cropping (defaults to a 1:1 circle). The file picker disables multi-select while cropping because the dialog handles one pending image at a time; without `crop`, multi-select is enabled when `maxCount > 1`. Only confirmed crops are uploaded. JPEG keeps white corners for a circular crop; PNG and WebP support transparency. |
| `thumbnailSize` | `number` | Thumbnail width and height in pixels. Defaults to `96`. |
| `thumbnailHeight` | `number` | Thumbnail frame height in pixels. Defaults to `thumbnailSize`; use for wide slots such as login-page backgrounds. |
| `placeholder` | `ReactNode` | Placeholder content when there is no preview (e.g. avatar initial). Defaults to a generic file icon. |
| `preview` | `boolean` | Whether clicking a thumbnail opens the image preview. Defaults to `true` for `NeImageUpload`. |

## NeUploadFile

| Field | Type | Description |
| --- | --- | --- |
| `uid` | `string` | Stable list key. |
| `name` | `string` | File name shown in the list and used as the default `alt`. |
| `status` | `'ready' \| 'uploading' \| 'done' \| 'error'` | Current upload/backfill state. |
| `size` / `mimeType` / `extension` | `number \| string` | Metadata when available. |
| `percent` | `number` | Upload progress (0–100) while `status === 'uploading'`. |
| `taskId` | `string` | Temporary upload task ID; submit it on save for newly uploaded files. |
| `fileId` | `string` | Formal storage file ID for bound files; also used to compute removed IDs. |
| `url` | `string` | Download or preview address. `DIRECT` locations are used as-is; protected URLs are resolved before rendering. |
| `hash` | `string` | File hash when returned by the upload response. |
| `errorMessage` | `string` | Error text shown for failed uploads. |
| `originFileObj` | `File` | Original local file kept in memory for local preview; never sent to the backend. |

## Examples

### Single attachment

```tsx
<NeUpload
  maxCount={1}
  uploadRequest={(file) => storageService.uploadSimpleFile(file)}
/>
```

### Deferred binding with backfill

```tsx
const [backfill, setBackfill] = useState({ ready: false, success: false });

<NeImageUpload
  maxCount={9}
  sourceEntity="product"
  sourceId={productId}
  sourceType="gallery"
  uploadRequest={(file) => storageService.uploadSimpleFile(file)}
  onBackfillComplete={(_files, success) => setBackfill({ ready: true, success })}
/>
```

### Business-supplied download locations

```tsx
<NeImageUpload
  maxCount={1}
  downloadLocations={product.coverLocations}
  refreshToken={product.updatedAt}
  onChange={(files) => setCoverFiles(files)}
/>
```

### Deferred removal for a saved record

```tsx
const removedFileIds = useRef<string[]>([]);

<NeImageUpload
  sourceEntity="product"
  sourceId={productId}
  sourceType="gallery"
  removalMode="deferred"
  onRemovalChange={(ids) => { removedFileIds.current = ids; }}
  uploadRequest={(file) => storageService.uploadSimpleFile(file)}
/>
```

### Display a saved image without upload controls

```tsx
import { NeImage } from '@/components/ne-image';

<NeImage src={product.coverUrl} alt={product.name} width={320} height={180} />
```

### Circular avatar crop

```tsx
<NeImageUpload
  maxCount={1}
  shape="circle"
  crop={{ shape: 'circle', aspect: 1 }}
  uploadRequest={(file) => storageService.uploadSimpleFile(file)}
/>
```

### Multiple images

```tsx
<NeImageUpload maxCount={9} uploadRequest={(file) => storageService.uploadSimpleFile(file)} />
```
