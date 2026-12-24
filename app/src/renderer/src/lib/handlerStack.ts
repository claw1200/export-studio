/** The newest handler for an id answers, until unregistering it uncovers the one before. */
export class HandlerStack<Id extends string, Handler> {
  private registrations: Partial<Record<Id, Handler>>[] = []

  get isEmpty(): boolean {
    return this.registrations.length === 0
  }

  register(handlers: Partial<Record<Id, Handler>>): () => void {
    const registration = { ...handlers }
    this.registrations.push(registration)
    return () => {
      this.registrations = this.registrations.filter((other) => other !== registration)
    }
  }

  get(id: Id): Handler | undefined {
    return this.registrations.findLast((handlers) => handlers[id])?.[id]
  }
}
