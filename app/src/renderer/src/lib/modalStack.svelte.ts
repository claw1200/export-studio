import { createContext, untrack } from 'svelte'

class ModalStack {
  private modals = $state.raw<HTMLDialogElement[]>([])

  push(modal: HTMLDialogElement): void {
    this.modals = [...untrack(() => this.modals), modal]
  }

  remove(modal: HTMLDialogElement): void {
    this.modals = untrack(() => this.modals).filter((open) => open !== modal)
  }

  isBehindAnother(modal: HTMLDialogElement | undefined): boolean {
    return !!modal && this.modals.includes(modal) && this.modals.at(-1) !== modal
  }

  isOverAnother(modal: HTMLDialogElement | undefined): boolean {
    const index = modal ? this.modals.indexOf(modal) : -1
    const notYetOpen = index < 0
    return notYetOpen ? this.modals.length > 0 : index > 0
  }
}

export const modalStack = new ModalStack()

export interface ModalContext {
  readonly overAnother: boolean
  readonly locked: boolean
  close(): void
}

export const [getModal, setModal] = createContext<ModalContext>()
