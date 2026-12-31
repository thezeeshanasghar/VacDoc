// Stops a stock entry from being posted twice. The server keeps the ClientRequestId of every bill, adjustment,
// transfer, sale and opening balance it accepts, and answers a repeated id with the first result without moving
// stock again. If the reply is lost (weak signal, timeout) the page shows "Failed to save" although the entry went
// through, and Save is pressed again: the same content then carries the same id.
export class RequestIds {
  private ids: { [content: string]: string } = {};

  // The same content gets the same id until clear(). `rowKey` keeps two identical rows of one form apart.
  idFor(content: any, rowKey: number = 0): string {
    const key = rowKey + '|' + JSON.stringify(content);
    if (!this.ids[key]) {
      this.ids[key] = Date.now().toString(36) + '-' + this.random() + this.random();
    }
    return this.ids[key];
  }

  // Call once the server has confirmed the save, so entering the same thing again on purpose is a new entry.
  clear() { this.ids = {}; }

  private random(): string { return Math.random().toString(36).slice(2, 12); }
}
