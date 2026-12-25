// Shared by the vf- pages: errors appear on the first tap of the button, then follow what is typed.
export abstract class FormPage {
  f: { [k: string]: string } = {};
  err: { [k: string]: string } = {};
  tried = false;
  busy = false;
  alert = '';

  protected abstract check(): { [k: string]: string };

  // Call on every (ngModelChange).
  changed(key: string): void {
    this.alert = '';
    if (this.tried) { this.err = this.check(); }
  }

  // True when the form may be sent; otherwise shows every message and moves to the first wrong field.
  protected ready(): boolean {
    if (this.busy) { return false; }
    this.tried = true;
    this.alert = '';
    this.err = this.check();
    const bad = Object.keys(this.f).filter(k => !!this.err[k])[0];
    if (!bad) { return true; }
    this.focus(bad);
    return false;
  }

  protected focus(key: string): void {
    const el = document.getElementById('vf-' + key);
    if (el) { el.focus(); }
  }
}

export const NO_SERVER = 'We could not reach the server. Check your internet and try again.';
