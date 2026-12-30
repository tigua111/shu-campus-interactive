import '../styles/phoneAlbum.css'

type PhotoId = string

interface PhotoRecord {
  id: PhotoId
  blob: Blob
  place: string
  createdAt: number
}

const DB_NAME = 'shu-film-phone-album'
const DB_VERSION = 1
const STORE_NAME = 'photos'
const memoryPhotos = new Map<PhotoId, PhotoRecord>()
const albumListeners = new Set<() => void>()
let databasePromise: Promise<IDBDatabase> | null = null
let sequence = 0

function makeId(): PhotoId {
  const cryptoObject = globalThis.crypto
  const randomId = cryptoObject?.randomUUID?.()
  if (randomId) return `photo-${randomId}`
  sequence += 1
  return `photo-${Date.now()}-${sequence}-${Math.random().toString(36).slice(2)}`
}

function cleanPlace(place: string): string {
  const value = place.trim()
  return value || '未標註地點'
}

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB 不可用'))

  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION)
    } catch (error) {
      reject(error)
      return
    }
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => database.close()
      resolve(database)
    }
    request.onerror = () => reject(request.error ?? new Error('無法開啟照片資料庫'))
    request.onblocked = () => reject(new Error('照片資料庫被其他分頁鎖定'))
  }).catch(error => {
    databasePromise = null
    throw error
  })

  return databasePromise
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('照片資料庫讀取失敗'))
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('照片資料庫寫入失敗'))
    transaction.onabort = () => reject(transaction.error ?? new Error('照片資料庫寫入中止'))
  })
}

async function writePersistent(record: PhotoRecord): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction(STORE_NAME, 'readwrite')
  transaction.objectStore(STORE_NAME).put(record)
  await transactionDone(transaction)
}

function isPhotoRecord(value: unknown): value is PhotoRecord {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<PhotoRecord>
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.place === 'string' &&
    typeof candidate.createdAt === 'number' &&
    Number.isFinite(candidate.createdAt) &&
    !!candidate.blob &&
    typeof candidate.blob.size === 'number' &&
    typeof candidate.blob.slice === 'function'
  )
}

async function readPersistent(): Promise<PhotoRecord[]> {
  const database = await openDatabase()
  const transaction = database.transaction(STORE_NAME, 'readonly')
  const valuesPromise = requestValue<unknown[]>(transaction.objectStore(STORE_NAME).getAll())
  const [values] = await Promise.all([valuesPromise, transactionDone(transaction)])
  return values.filter(isPhotoRecord)
}

async function deletePersistent(id: PhotoId): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction(STORE_NAME, 'readwrite')
  transaction.objectStore(STORE_NAME).delete(id)
  await transactionDone(transaction)
}

function notifyAlbumListeners(): void {
  for (const listener of albumListeners) {
    try {
      listener()
    } catch {
      // UI 刷新失敗不應影響照片儲存結果。
    }
  }
}

/**
 * 將原圖儲存在本機 IndexedDB；瀏覽器拒絕或不支援時改存本頁記憶體，並以 persistent=false 告知。
 */
export async function storePhoto(blob: Blob, place: string): Promise<{ persistent: boolean }> {
  const record: PhotoRecord = {
    id: makeId(),
    blob,
    place: cleanPlace(place),
    createdAt: Date.now(),
  }

  try {
    await writePersistent(record)
    notifyAlbumListeners()
    return { persistent: true }
  } catch {
    memoryPhotos.set(record.id, record)
    notifyAlbumListeners()
    return { persistent: false }
  }
}

async function loadPhotos(): Promise<PhotoRecord[]> {
  let persistent: PhotoRecord[] = []
  try {
    persistent = await readPersistent()
  } catch {
    // IndexedDB 不可用時仍顯示本頁記憶體內的照片。
  }

  const byId = new Map<PhotoId, PhotoRecord>()
  for (const photo of persistent) byId.set(photo.id, photo)
  for (const photo of memoryPhotos.values()) byId.set(photo.id, photo)
  return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt)
}

function formatDate(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('zh-TW', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(timestamp)
  } catch {
    return new Date(timestamp).toLocaleString()
  }
}

function makeElement<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  element.className = className
  return element
}

function makeButton(className: string, label: string): HTMLButtonElement {
  const button = makeElement('button', className)
  button.type = 'button'
  button.setAttribute('aria-label', label)
  return button
}

function setText(element: HTMLElement, text: string): void {
  element.textContent = text
}

function triggerCamera(camera: () => void): void {
  try {
    camera()
  } catch {
    // 相機由呼叫端提供；相機初始化失敗不應拆掉相簿 UI。
  }
}

function makeDownloadName(photo: PhotoRecord): string {
  const extension = photo.blob.type.split('/')[1]?.split(';')[0]?.replace(/[^a-z0-9]+/gi, '') || 'jpg'
  return `世新校園-${photo.createdAt}.${extension}`
}

/**
 * 掛載手機相簿 shell。回傳函數會移除 DOM、事件、訂閱與所有照片 object URL。
 */
export function mountAlbum(root: HTMLElement, camera: () => void): () => void {
  const hadRootClass = root.classList.contains('pa-root')
  root.classList.add('pa-root')

  const shell = makeElement('section', 'pa-shell')
  shell.setAttribute('aria-label', '手機相簿')
  const body = makeElement('main', 'pa-body')
  const toolbar = makeElement('div', 'pa-toolbar')
  const toolbarTitle = makeElement('h1', 'pa-toolbar-title')
  setText(toolbarTitle, '此瀏覽器的照片')
  const cameraButton = makeButton('pa-camera-button', '開啟相機')
  cameraButton.textContent = '拍照'
  toolbar.append(toolbarTitle, cameraButton)

  const status = makeElement('p', 'pa-status')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')
  setText(status, '讀取相簿中…')
  const grid = makeElement('div', 'pa-grid')
  grid.setAttribute('role', 'list')
  grid.setAttribute('aria-label', '照片列表')
  body.append(toolbar, status, grid)

  const empty = makeElement('section', 'pa-empty')
  empty.hidden = true
  const emptyIcon = makeElement('div', 'pa-empty-icon')
  emptyIcon.setAttribute('aria-hidden', 'true')
  emptyIcon.textContent = '▧'
  const emptyTitle = makeElement('h2', 'pa-empty-title')
  setText(emptyTitle, '還沒有照片')
  const emptyText = makeElement('p', 'pa-empty-text')
  setText(emptyText, '拍下校園裡喜歡的風景，照片會留在這台裝置。')
  const emptyCamera = makeButton('pa-empty-button', '開啟相機拍照')
  emptyCamera.textContent = '開啟相機'
  empty.append(emptyIcon, emptyTitle, emptyText, emptyCamera)
  body.append(empty)

  const viewer = makeElement('section', 'pa-viewer')
  viewer.hidden = true
  viewer.setAttribute('role', 'dialog')
  viewer.setAttribute('aria-modal', 'true')
  viewer.setAttribute('aria-label', '照片檢視')
  const viewerBar = makeElement('div', 'pa-viewer-bar')
  const viewerBack = makeButton('pa-viewer-back', '返回照片列表')
  viewerBack.textContent = '‹ 返回'
  const viewerActions = makeElement('div', 'pa-viewer-actions')
  const downloadButton = makeButton('pa-download-button', '下載原圖')
  downloadButton.textContent = '下載'
  const deleteButton = makeButton('pa-delete-button', '刪除照片')
  deleteButton.textContent = '刪除'
  viewerActions.append(downloadButton, deleteButton)
  viewerBar.append(viewerBack, viewerActions)

  const viewerMedia = makeElement('div', 'pa-viewer-media')
  const viewerImage = makeElement('img', 'pa-viewer-image')
  viewerImage.alt = ''
  viewerImage.decoding = 'async'
  viewerImage.draggable = false
  viewerMedia.append(viewerImage)

  const viewerInfo = makeElement('div', 'pa-viewer-info')
  const viewerPlace = makeElement('strong', 'pa-viewer-place')
  const viewerDate = makeElement('span', 'pa-viewer-date')
  viewerInfo.append(viewerPlace, viewerDate)
  const viewerNav = makeElement('div', 'pa-viewer-nav')
  const previousButton = makeButton('pa-nav-button pa-previous-button', '上一張')
  previousButton.textContent = '‹ 上一張'
  const nextButton = makeButton('pa-nav-button pa-next-button', '下一張')
  nextButton.textContent = '下一張 ›'
  viewerNav.append(previousButton, nextButton)
  const confirmation = makeElement('div', 'pa-confirmation')
  confirmation.hidden = true
  const confirmationText = makeElement('span', 'pa-confirmation-text')
  setText(confirmationText, '確定要刪除這張照片？')
  const confirmationActions = makeElement('div', 'pa-confirmation-actions')
  const cancelDelete = makeButton('pa-confirm-cancel', '取消刪除')
  cancelDelete.textContent = '取消'
  const confirmDelete = makeButton('pa-confirm-ok', '確認刪除')
  confirmDelete.textContent = '確認刪除'
  confirmationActions.append(cancelDelete, confirmDelete)
  confirmation.append(confirmationText, confirmationActions)
  viewer.append(viewerBar, viewerMedia, viewerInfo, viewerNav, confirmation)

  shell.append(body, viewer)
  root.append(shell)

  let disposed = false
  let photos: PhotoRecord[] = []
  let currentId: PhotoId | null = null
  let refreshSerial = 0
  let previousFocus: HTMLElement | null = null
  const photoUrls = new Map<PhotoId, string>()

  function isViewerOpen(): boolean {
    return !viewer.hidden
  }

  function currentPhoto(): PhotoRecord | null {
    if (!currentId) return null
    return photos.find(photo => photo.id === currentId) ?? null
  }

  function revokePhotoUrl(id: PhotoId): void {
    const url = photoUrls.get(id)
    if (!url) return
    URL.revokeObjectURL(url)
    photoUrls.delete(id)
  }

  function syncPhotoUrls(): void {
    const ids = new Set(photos.map(photo => photo.id))
    for (const id of photoUrls.keys()) {
      if (!ids.has(id)) revokePhotoUrl(id)
    }
    for (const photo of photos) {
      if (!photoUrls.has(photo.id)) photoUrls.set(photo.id, URL.createObjectURL(photo.blob))
    }
  }

  function closeConfirmation(): void {
    confirmation.hidden = true
  }

  function updateViewer(): void {
    const photo = currentPhoto()
    if (!photo) {
      closeViewer()
      return
    }
    const index = photos.findIndex(item => item.id === photo.id)
    viewerImage.src = photoUrls.get(photo.id) ?? ''
    viewerImage.alt = `${photo.place}，${formatDate(photo.createdAt)}`
    setText(viewerPlace, photo.place)
    setText(viewerDate, formatDate(photo.createdAt))
    previousButton.disabled = photos.length < 2
    nextButton.disabled = photos.length < 2
    previousButton.setAttribute('aria-disabled', String(photos.length < 2))
    nextButton.setAttribute('aria-disabled', String(photos.length < 2))
    if (photos.length > 1) {
      previousButton.title = `上一張（${index + 1} / ${photos.length}）`
      nextButton.title = `下一張（${index + 1} / ${photos.length}）`
    } else {
      previousButton.removeAttribute('title')
      nextButton.removeAttribute('title')
    }
    downloadButton.disabled = false
    deleteButton.disabled = false
  }

  function closeViewer(restoreFocus = true): void {
    if (!isViewerOpen()) return
    viewer.hidden = true
    grid.removeAttribute('aria-hidden')
    viewerImage.removeAttribute('src')
    closeConfirmation()
    const focusTarget = previousFocus
    previousFocus = null
    if (restoreFocus && focusTarget?.isConnected) focusTarget.focus({ preventScroll: true })
  }

  function openViewer(id: PhotoId, focusTarget: HTMLElement): void {
    if (!photos.some(photo => photo.id === id)) return
    previousFocus = focusTarget
    currentId = id
    viewer.hidden = false
    grid.setAttribute('aria-hidden', 'true')
    closeConfirmation()
    updateViewer()
    viewerBack.focus({ preventScroll: true })
  }

  function renderGrid(): void {
    syncPhotoUrls()
    grid.replaceChildren()
    status.hidden = true
    empty.hidden = photos.length !== 0
    grid.hidden = photos.length === 0
    if (photos.length === 0) return

    for (const photo of photos) {
      const card = makeElement('button', 'pa-photo-card')
      card.type = 'button'
      card.setAttribute('role', 'listitem')
      card.setAttribute('aria-label', `查看 ${photo.place}，${formatDate(photo.createdAt)}`)
      const image = makeElement('img', 'pa-photo-image')
      image.src = photoUrls.get(photo.id) ?? ''
      image.alt = photo.place
      image.loading = 'lazy'
      image.decoding = 'async'
      image.draggable = false
      const caption = makeElement('span', 'pa-photo-caption')
      const place = makeElement('strong', 'pa-photo-place')
      setText(place, photo.place)
      const date = makeElement('small', 'pa-photo-date')
      setText(date, formatDate(photo.createdAt))
      caption.append(place, date)
      card.append(image, caption)
      card.addEventListener('click', () => openViewer(photo.id, card))
      grid.append(card)
    }
  }

  async function refresh(): Promise<void> {
    const serial = ++refreshSerial
    const nextPhotos = await loadPhotos()
    if (disposed || serial !== refreshSerial) return
    photos = nextPhotos
    if (currentId && !photos.some(photo => photo.id === currentId)) {
      currentId = null
      closeViewer(false)
    }
    renderGrid()
    if (isViewerOpen()) updateViewer()
  }

  function moveViewer(step: -1 | 1): void {
    if (photos.length < 2 || !currentId) return
    const index = photos.findIndex(photo => photo.id === currentId)
    if (index < 0) return
    const nextIndex = (index + step + photos.length) % photos.length
    currentId = photos[nextIndex].id
    closeConfirmation()
    updateViewer()
  }

  async function removeCurrentPhoto(): Promise<void> {
    const photo = currentPhoto()
    if (!photo) return
    confirmDelete.disabled = true
    try {
      if (memoryPhotos.delete(photo.id)) {
        // 記憶體降級照片不需要碰 IndexedDB。
      } else {
        await deletePersistent(photo.id)
      }
      if (disposed) return
      const deletedIndex = photos.findIndex(item => item.id === photo.id)
      revokePhotoUrl(photo.id)
      photos = photos.filter(item => item.id !== photo.id)
      currentId = photos[deletedIndex]?.id ?? photos[deletedIndex - 1]?.id ?? null
      if (photos.length === 0) {
        closeViewer(false)
        renderGrid()
      } else {
        closeConfirmation()
        renderGrid()
        viewer.hidden = false
        grid.setAttribute('aria-hidden', 'true')
        updateViewer()
      }
    } catch {
      setText(status, '刪除失敗，照片仍保留。')
      status.hidden = false
    } finally {
      confirmDelete.disabled = false
    }
  }

  function downloadCurrentPhoto(): void {
    const photo = currentPhoto()
    const url = photo ? photoUrls.get(photo.id) : undefined
    if (!photo || !url) return
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = makeDownloadName(photo)
    anchor.rel = 'noopener'
    document.body?.append(anchor)
    anchor.click()
    anchor.remove()
  }

  const refreshListener = () => {
    if (!disposed) void refresh()
  }
  albumListeners.add(refreshListener)
  cameraButton.addEventListener('click', () => triggerCamera(camera))
  emptyCamera.addEventListener('click', () => triggerCamera(camera))
  viewerBack.addEventListener('click', () => closeViewer())
  previousButton.addEventListener('click', () => moveViewer(-1))
  nextButton.addEventListener('click', () => moveViewer(1))
  downloadButton.addEventListener('click', downloadCurrentPhoto)
  deleteButton.addEventListener('click', () => {
    confirmation.hidden = false
    confirmDelete.focus({ preventScroll: true })
  })
  cancelDelete.addEventListener('click', closeConfirmation)
  confirmDelete.addEventListener('click', () => void removeCurrentPhoto())

  void refresh().catch(() => {
    if (disposed) return
    status.hidden = false
    setText(status, '目前無法讀取相簿，仍可使用本頁暫存照片。')
    photos = [...memoryPhotos.values()].sort((a, b) => b.createdAt - a.createdAt)
    renderGrid()
  })

  return () => {
    if (disposed) return
    disposed = true
    refreshSerial += 1
    albumListeners.delete(refreshListener)
    for (const id of photoUrls.keys()) revokePhotoUrl(id)
    viewerImage.removeAttribute('src')
    shell.remove()
    if (!hadRootClass) root.classList.remove('pa-root')
  }
}
