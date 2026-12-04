/**
 * Wraps made on this device. A shared link opened by its owner plays as their
 * own story; opened by anyone else, the questions become "how well do you know
 * them?". Nothing leaves the device.
 */
const KEY = "chesswrap-mine"

export function rememberMine(id: string) {
  try {
    const ids: string[] = JSON.parse(localStorage.getItem(KEY) || "[]")
    if (!ids.includes(id)) localStorage.setItem(KEY, JSON.stringify([id, ...ids].slice(0, 20)))
  } catch {
    // private mode: friends' view it is
  }
}

export function isMine(id: string): boolean {
  try {
    return (JSON.parse(localStorage.getItem(KEY) || "[]") as string[]).includes(id)
  } catch {
    return false
  }
}
