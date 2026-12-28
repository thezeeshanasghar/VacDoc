import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { PaService } from 'src/app/services/pa.service';
import { ToastService } from 'src/app/shared/toast.service';
import { today } from 'src/app/shared/time';
import { ScheduleVisitModel, emptyVisit, rememberArea } from 'src/app/shared/schedule-visit/schedule-visit.component';

// What the doctor already typed on another screen, so Reassign never loses it.
export interface ReassignPreset { paId: number; date: string; visit: ScheduleVisitModel; notes: string; }

// One Reassign sheet for the patient page, Bookings and PA Tracking (PA_ASSIGN_FIXES_SPEC.md R6).
// Another PA, or the same PA on another date or time: the server edits the same assignment then.
@Component({
  selector: 'app-reassign-sheet',
  templateUrl: './reassign-sheet.component.html',
  styleUrls: ['./reassign-sheet.component.scss']
})
export class ReassignSheetComponent implements OnInit {
  // AssignmentId, PaId, PaName, and when known TargetDate, IsScheduledVisit, WindowStart, WindowMinutes, Area, Notes, BookingId.
  @Input() asg: any;
  @Input() pas: any[] = [];
  @Input() preset: ReassignPreset = null;
  // The home booking this visit is for, when the assignment has none yet. The server links and confirms it.
  @Input() bookingId: number = null;
  @Input() bookingComment = '';
  // Vaccines on this visit are already marked given.
  @Input() given = false;
  @Input() reason = '';
  @Input() managerId: number = null;
  @Input() callerUserId: number;
  @Input() securityStamp: string;
  @Output() done = new EventEmitter<{ paId: number; paName: string; samePa: boolean; date: string; time: string }>();
  // true when a save failed first: the page behind may be out of date and must load again.
  @Output() closed = new EventEmitter<boolean>();

  list: any[] = [];
  paId: number = null;
  date = '';
  visit: ScheduleVisitModel = emptyVisit();
  notes = '';
  forced = false;
  busy = false;
  error = '';
  private before = '';
  private failed = false;

  constructor(private paService: PaService, private toastService: ToastService) { }

  ngOnInit() {
    const a = this.asg || {};
    this.paId = a.PaId || null;
    this.date = a.TargetDate ? String(a.TargetDate).slice(0, 10) : '';
    this.visit = { on: !!a.IsScheduledVisit, windowStart: a.WindowStart || '', windowMinutes: a.WindowMinutes || 60, area: a.Area || '' };
    this.notes = a.Notes || '';
    this.before = this.state();
    this.forced = !!this.bookingId || !!(a.IsScheduledVisit && a.BookingId);
    if (this.preset) {
      this.paId = this.preset.paId;
      // Left as the other screen filled it in ("today", no visit), it is not a change: the PA's own day, time and area stay.
      const untouched = !this.preset.date || (!this.bookingId && !this.preset.visit.on && this.preset.date === today());
      if (!untouched || !this.date) { this.date = this.preset.date || this.date; }
      if (this.preset.visit.on) { this.visit = Object.assign({}, this.preset.visit); }
      this.notes = (this.preset.notes || '').trim() || this.notes;
    }
    // The PA who has it now comes first, so the date below reads as theirs. They stay listed even when inactive.
    const holder = this.pas.filter((p: any) => p.Id === a.PaId);
    this.list = (holder.length || !a.PaId ? holder : [{ Id: a.PaId, Name: a.PaName || 'PA' }])
      .concat(this.pas.filter((p: any) => p.Id !== a.PaId));
  }

  private state(): string {
    const v = this.visit;
    return [this.date || '', v.on ? (v.windowStart || '') : '', v.on ? v.windowMinutes : '', v.on ? (v.area || '').trim() : '', v.on, (this.notes || '').trim()].join('|');
  }

  isHolder(pa: any): boolean { return !!(this.asg && pa.Id === this.asg.PaId); }
  isOff(pa: any): boolean { return pa.IsOnShift === false && !this.isHolder(pa); }
  get samePa(): boolean { return !!(this.asg && this.paId === this.asg.PaId); }
  get changed(): boolean { return !this.samePa || !!this.bookingId || this.state() !== this.before; }
  get paName(): string {
    const p = this.list.find((x: any) => x.Id === this.paId);
    return p ? p.Name : '';
  }
  get buttonText(): string {
    if (this.busy) { return 'SAVING...'; }
    if (!this.changed) { return 'CHANGE THE PA, DATE OR TIME'; }
    return this.samePa ? 'SAVE CHANGES' : 'REASSIGN TO ' + this.paName.toUpperCase();
  }

  initials(name: string): string {
    const parts = (name || '?').trim().split(/\s+/);
    return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  pick(pa: any) { if (!this.isOff(pa)) { this.paId = pa.Id; } }

  close() { if (!this.busy) { this.closed.emit(this.failed); } }

  save() {
    if (this.busy || !this.paId || !this.changed) { return; }
    const v = this.visit;
    // Sent explicitly (including "off") so the server applies exactly what the sheet shows.
    const extra: any = {
      Notes: this.notes || '',
      IsScheduledVisit: !!v.on,
      WindowStart: v.on ? (v.windowStart || null) : null,
      WindowMinutes: v.windowMinutes,
      Area: v.on ? ((v.area || '').trim() || null) : null
    };
    if (this.bookingId) {
      extra.BookingId = this.bookingId;
      extra.BookingDoctorComment = this.bookingComment || '';
    }
    this.busy = true;
    this.error = '';
    const samePa = this.samePa;
    const name = this.paName;
    this.paService.reassignAssignment(this.asg.AssignmentId, this.paId, this.date || null, this.managerId || null,
      this.callerUserId, this.securityStamp, this.reason || undefined, extra).subscribe(
      (res: any) => {
        this.busy = false;
        if (res && res.IsSuccess) {
          if (v.on) { rememberArea(v.area); }
          this.toastService.create(samePa ? 'Visit changed. ' + name + ' still has it.' : 'Reassigned to ' + name, 'success');
          this.done.emit({ paId: this.paId, paName: name, samePa, date: this.date, time: v.on ? v.windowStart : '' });
        } else {
          // The sheet stays open, so nothing typed is lost.
          this.failed = true;
          this.error = (res && res.Message) || 'Failed to reassign';
        }
      },
      () => { this.busy = false; this.failed = true; this.error = 'Connection lost. Check the visit before trying again.'; }
    );
  }
}
