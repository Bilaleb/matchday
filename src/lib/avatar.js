// Turn a picked photo into a small square JPEG data URL the API accepts.
const MAX_SOURCE_BYTES = 8 * 1024 * 1024
const TARGET_SIZE = 192
const MAX_DATA_URL = 58_000

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not read that image'))
    }
    image.src = url
  })
}

export async function readAvatarFile(file) {
  if (!file) throw new Error('Choose a photo first')
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Use a JPG, PNG or WebP photo')
  }
  if (file.size > MAX_SOURCE_BYTES) throw new Error('That photo is too large')

  const image = await loadImage(file)
  const side = Math.min(image.width, image.height)
  const canvas = document.createElement('canvas')
  canvas.width = TARGET_SIZE
  canvas.height = TARGET_SIZE
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#0B0F19'
  ctx.fillRect(0, 0, TARGET_SIZE, TARGET_SIZE)
  ctx.drawImage(
    image,
    (image.width - side) / 2,
    (image.height - side) / 2,
    side,
    side,
    0,
    0,
    TARGET_SIZE,
    TARGET_SIZE,
  )

  let dataUrl = canvas.toDataURL('image/jpeg', 0.78)
  if (dataUrl.length > MAX_DATA_URL) dataUrl = canvas.toDataURL('image/jpeg', 0.55)
  return dataUrl
}
