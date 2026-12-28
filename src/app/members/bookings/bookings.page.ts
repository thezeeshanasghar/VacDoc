import { ScheduleVisitModel, emptyVisit, visitPayload, rememberArea } from 'src/app/shared/schedule-visit/schedule-visit.component';
import { ReassignPreset } from 'src/app/shared/reassign-sheet/reassign-sheet.component';
import { clock12, diffDays, formatDay, parseDay, parseInstant, today } from 'src/app/shared/time';
import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoadingController, AlertController, Platform } from '@ionic/angular';
import { Storage } from '@ionic/storage';
import { forkJoin } from 'rxjs';
import { environment } from 'src/environments/environment.prod';
import { ToastService } from 'src/app/shared/toast.service';
import { BookingService } from 'src/app/services/booking.service';
import { ClinicService } from 'src/app/services/clinic.service';
import { PaService } from 'src/app/services/pa.service';
import { VaccineService } from 'src/app/services/vaccine.service';

@Component({
  selector: 'app-bookings',
  templateUrl: './bookings.page.html',
  styleUrls: ['./bookings.page.scss'],
})
export class BookingsPage {

  allBookings: any[] = [];
  bookings: any[] = [];
  // Defaults to Pending so the list opens on what needs action; doctor/PA can pick
  // "All" (or another status) from the Status filter pills to see everything.
  selectedStatus: string = 'Pending';
  selectedType: string = '';
  selectedClinicId: number | string = '';
  selectedCity: string = '';
  fromDate: string = '';
  toDate: string = '';
  searchText: string = '';
  filtersOpen: boolean = false;
  clinic: any;
  clinics: any[] = [];
  cityOptions: string[] = [];
  usertype: any;
  expandedId: number = 0;
  // Booked group per booking id: the child's vaccine group that matches what was booked.
  bookedGroups: { [id: number]: any } = {};
  doctorComment: string = '';
  activeTab: string = 'bookings';
  homeCities: any[] = [];
  newCityName: string = '';
  doctorId: number = 0;
  paList: any[] = [];
  selectedPAId: number = 0;
  paGuidelines: string = '';
  paTargetDate: string = '';
  assignVisit: ScheduleVisitModel = emptyVisit();
  // Parent's preferred day when it is already past (the prefill moves to today).
  parentAskedFor: string = '';
  // Home booking whose "Confirm without PA" warning is showing.
  confirmNoPaId: number = 0;
  // Create refused because a not-yet-started visit already holds the group: offer Reassign.
  blocked: any = null;
  // Reassign sheet (app-reassign-sheet): open while reassignAsg is set.
  reassignAsg: any = null;
  reassignFor: any = null;
  reassignPreset: ReassignPreset = null;
  callerUserId: number = null;
  securityStamp: string = null;
  // ?open=<bookingId> from the bell; opened once the list has loaded.
  private pendingOpenId: number = 0;

  constructor(
    public loadingController: LoadingController,
    private alertController: AlertController,
    private storage: Storage,
    private toastService: ToastService,
    private bookingService: BookingService,
    private clinicService: ClinicService,
    private paService: PaService,
    private vaccineService: VaccineService,
    private platform: Platform,
    private router: Router,
    private route: ActivatedRoute,
  ) {
    this.route.queryParamMap.subscribe((q) => {
      const id = Number(q.get('open') || 0);
      if (id) {
        this.pendingOpenId = id;
        if (this.allBookings.length > 0) { this.openPending(); }
      }
    });
  }

  // Expand and scroll to the booking the notification pointed at. A hidden twin opens its
  // visible request; a filter that hides it is cleared first.
  private openPending() {
    const id = this.pendingOpenId;
    if (!id) { return; }
    let target = this.allBookings.find((b: any) => b.Id === id);
    if (!target) { return; }
    this.pendingOpenId = 0;
    if (this.isHiddenTwin(target)) {
      const first = this.pendingTwins(target).concat([target]).sort((x: any, y: any) => x.Id - y.Id)[0];
      target = first;
    }
    if (this.bookings.indexOf(target) === -1) {
      this.selectedStatus = '';
      this.selectedType = '';
      this.selectedClinicId = '';
      this.selectedCity = '';
      this.fromDate = '';
      this.toDate = '';
      this.searchText = '';
      this.applyFilters();
    }
    if (this.expandedId !== target.Id) { this.toggleExpand(target); }
    const elId = 'booking-' + target.Id;
    setTimeout(() => {
      const el = document.getElementById(elId);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }, 150);
  }

  // Pending requests of the same child, type and preferred day (parent app double-submits).
  pendingTwins(b: any): any[] {
    if (!b || b.Status !== 'Pending') { return []; }
    const day = b.PreferredDate ? String(b.PreferredDate).slice(0, 10) : '';
    return this.allBookings.filter((o: any) => o.Id !== b.Id && o.Status === 'Pending'
      && o.ChildId === b.ChildId && o.Type === b.Type
      && (o.PreferredDate ? String(o.PreferredDate).slice(0, 10) : '') === day);
  }

  // Only the oldest request of a twin set is listed; the rest are folded into it.
  private isHiddenTwin(b: any): boolean {
    return this.pendingTwins(b).some((o: any) => o.Id < b.Id);
  }

  twinNote(b: any): string {
    const twins = this.pendingTwins(b);
    if (twins.length === 0) { return ''; }
    const mine = parseInstant(b.CreatedAt);
    let gapMs = 0;
    twins.forEach((o: any) => {
      const t = parseInstant(o.CreatedAt);
      if (mine && t) { gapMs = Math.max(gapMs, Math.abs(t.getTime() - mine.getTime())); }
    });
    const sec = Math.round(gapMs / 1000);
    const gap = sec < 60 ? sec + ' s' : sec < 3600 ? Math.round(sec / 60) + ' min'
      : sec < 86400 ? Math.round(sec / 3600) + ' h' : Math.round(sec / 86400) + ' d';
    const n = twins.length;
    return n + ' more request' + (n > 1 ? 's' : '') + ' for this child sent ' + gap + ' apart. '
      + (n > 1 ? 'They close' : 'It closes') + ' when you assign.';
  }

  ionViewWillEnter() {
    this.storage.get(environment.USER).then((user) => {
      this.usertype = user;
      if (user && user.UserType === 'PA') {
        this.paService.getPaClinics(Number(user.PAId)).subscribe(
          (res) => {
            if (res && res.IsSuccess && res.ResponseData && res.ResponseData.length > 0) {
              this.clinics = res.ResponseData;
              const online = res.ResponseData.find((c: any) => c.IsOnline);
              this.clinic = online ? online : res.ResponseData[0];
              this.loadBookings();
            }
          },
          (err) => { this.toastService.create('Failed to load clinics', 'danger'); }
        );
      } else {
        this.storage.get(environment.DOCTOR_Id).then((docId) => {
          this.doctorId = docId || 0;
          this.storage.get(environment.ON_CLINIC).then((clinic) => {
            this.clinic = clinic;
            this.loadBookings();
            this.loadHomeCities();
            this.loadPAs();
            this.loadClinics();
          });
        });
      }
    });
  }

  loadHomeCities() {
    this.bookingService.getHomeCities(1).subscribe(
      (res) => {
        if (res && res.IsSuccess) { this.homeCities = res.ResponseData || []; }
      },
      (err) => {}
    );
  }

  loadPAs() {
    if (!this.doctorId) { return; }
    this.paService.getPAsForDoctor(this.doctorId).subscribe(
      (res) => {
        this.paList = (res || []).filter(function(p: any) { return p.IsActive !== false; });
      },
      (err) => {}
    );
  }

  loadClinics() {
    if (!this.doctorId) { return; }
    this.clinicService.getClinics(this.doctorId).subscribe(
      (res) => {
        if (res && res.IsSuccess) {
          this.clinics = res.ResponseData || [];
        }
      },
      (err) => {}
    );
  }

  // Finds the ONE vaccine group of the child that this booking is for, by matching the booked
  // vaccine names (free text) and the preferred date against the child's schedule. Only groups
  // that still have something to give are considered. No match = nothing preselected; the
  // doctor uses "Choose group" (the child's normal vaccine page).
  loadBookedGroup(booking: any) {
    this.bookedGroups[booking.Id] = { state: 'loading' };
    this.vaccineService.getVaccinationById(String(booking.ChildId)).subscribe(
      (res) => {
        const schedules = (res && res.IsSuccess && res.ResponseData) ? res.ResponseData : [];
        this.bookedGroups[booking.Id] = this.matchBookedGroup(booking, schedules);
      },
      (err) => { this.bookedGroups[booking.Id] = { state: 'none' }; }
    );
  }

  private matchBookedGroup(booking: any, schedules: any[]): any {
    const groups: any = {};
    schedules.filter((s: any) => s.IsSkip !== true).forEach((s: any) => {
      // API schedule dates are dd-MM-yyyy; normalise to yyyy-MM-dd so Date() and the date pipe can read them.
      const k = parseDay(s.Date);
      if (!groups[k]) { groups[k] = []; }
      groups[k].push(s);
    });
    const tokens = String(booking.Vaccines || '').toLowerCase().split(/[,;\n\/&+]+/)
      .map((x: string) => x.trim()).filter((x: string) => x.length >= 3);
    const pref: string | null = booking.PreferredDate ? parseDay(booking.PreferredDate) : null;
    let bestKey: string | null = null;
    let bestScore = 0;
    let bestGap = Number.MAX_VALUE;
    Object.keys(groups).forEach((k: string) => {
      const g = groups[k];
      if (!g.some((s: any) => !s.IsDone)) { return; }
      const names = g.map((s: any) => String((s.Dose && s.Dose.Name) || '').toLowerCase());
      let score = 0;
      tokens.forEach((tk: string) => {
        if (names.some((n: string) => n.indexOf(tk) >= 0)) { score++; }
      });
      const gap = pref === null ? 0 : Math.abs(diffDays(k, pref));
      if (score > 0 && (score > bestScore || (score === bestScore && gap < bestGap))) {
        bestKey = k; bestScore = score; bestGap = gap;
      }
    });
    if (!bestKey && pref !== null) {
      // No vaccine name matched: take the group due exactly on the preferred day, if any.
      Object.keys(groups).forEach((k: string) => {
        if (k === pref && groups[k].some((s: any) => !s.IsDone)) { bestKey = k; }
      });
    }
    if (!bestKey) { return { state: 'none' }; }
    const g = groups[bestKey];
    return {
      state: 'matched',
      date: bestKey,
      doses: g.map((s: any) => String((s.Dose && s.Dose.Name) || '')),
      undoneIds: g.filter((s: any) => !s.IsDone).map((s: any) => s.Id),
      allIds: g.map((s: any) => s.Id)
    };
  }

  // "Change" / "Choose group": the child's normal vaccine page, as if nothing was booked.
  // The doctor assigns a group there; the Assign sheet opens on this booking and confirms it.
  openChildVaccinePage(booking: any) {
    this.router.navigate(['/members/child/vaccine/' + booking.ChildId], { queryParams: { booking: booking.Id } });
  }

  assigning = false;   // one save at a time

  async assignPA(booking: any) {
    if (this.assigning) { return; }
    if (!this.selectedPAId) {
      this.toastService.create('Select a PA first.', 'danger');
      return;
    }
    const grp = this.bookedGroups[booking.Id];
    if (!grp || grp.state !== 'matched') {
      this.toastService.create('No vaccine group matches this booking. Use Choose group.', 'warning');
      return;
    }
    // Set before anything is awaited: a quick second tap must not send a second visit.
    this.assigning = true;
    var notes = (this.paGuidelines || '').trim() || booking.Vaccines || '';
    const callerUserId = this.usertype && this.usertype.Id ? Number(this.usertype.Id) : undefined;
    const securityStamp = await this.storage.get(environment.SECURITY_STAMP);
    // Kept as sent: the doctor may open another booking before the server answers.
    const sent = { paId: this.selectedPAId, date: this.paTargetDate, time: this.assignVisit.windowStart, area: this.assignVisit.area };
    const chosen = this.paList.find((p: any) => p.Id === sent.paId);
    // One group only. The assignment itself confirms the booking and notifies the parent.
    this.paService.createAssignment({
      DoctorId: this.doctorId,
      ClinicId: booking.ClinicId,
      PersonalAssistantId: this.selectedPAId,
      ChildId: booking.ChildId,
      Notes: notes,
      TargetDate: this.paTargetDate || null,
      ...visitPayload(this.assignVisit),
      BookingId: booking.Id,
      BookingDoctorComment: this.doctorComment,
      ScheduleIds: grp.undoneIds,
      GroupScheduleIds: grp.allIds
    }, callerUserId, securityStamp).subscribe(
      (r) => {
        this.assigning = false;
        if (r && r.IsSuccess) {
          this.markHeld(booking, chosen ? chosen.Name : '', sent.date, sent.time);
          rememberArea(sent.area);
          this.assignVisit = emptyVisit();
          this.toastService.create('PA assigned and booking confirmed. Parent notified.');
        } else if (r && r.BlockedByAssignment && !r.BlockingStarted) {
          // A visit nobody has started holds this group: show who has it and offer Reassign.
          this.blocked = {
            bookingId: booking.Id,
            assignmentId: r.BlockingAssignmentId,
            holderId: r.BlockingPaId,
            holderName: r.BlockingPaName || 'another PA',
            when: r.BlockingTargetDate || '',
            assigned: r.BlockingAssignedDate || '',
            newPaName: chosen ? chosen.Name : 'this PA'
          };
        } else {
          this.toastService.create((r && r.Message) ? r.Message : 'PA assignment failed.', 'danger');
        }
      },
      (err) => { this.assigning = false; this.toastService.create('PA assignment failed.', 'danger'); }
    );
  }

  // "Already with X": Reassign opens with the PA, date, time and guidelines typed here, and links this booking
  // (the server confirms it and tells the parent). PA_ASSIGN_FIXES_SPEC.md R6.
  async reassignBlocked(booking: any) {
    if (!this.blocked || !this.selectedPAId) { return; }
    this.callerUserId = this.usertype && this.usertype.Id ? Number(this.usertype.Id) : null;
    this.securityStamp = await this.storage.get(environment.SECURITY_STAMP);
    const preset: ReassignPreset = {
      paId: this.selectedPAId, date: this.paTargetDate, visit: Object.assign({}, this.assignVisit), notes: (this.paGuidelines || '').trim()
    };
    const id = this.blocked.assignmentId;
    const failed = () => { this.toastService.create('Could not load this visit. Try again.', 'danger'); };
    // The sheet needs the visit as the PA has it now. Without it, saving would wipe their guidelines.
    this.paService.getActiveAssignmentsForDoctor(this.doctorId).subscribe((r: any) => {
      const held = ((r && r.ResponseData) || []).find((a: any) => a.AssignmentId === id);
      if (!held) { failed(); return; }
      if (!this.blocked || this.blocked.assignmentId !== id) { return; }   // the doctor moved on
      this.reassignPreset = preset;
      this.reassignFor = booking;
      this.reassignAsg = held;
    }, failed);
  }

  // Closed without saving. After a refused save the visit may have changed, so the list and the "already with" box go.
  reassignClosed(failed: boolean) {
    this.reassignAsg = null;
    this.reassignFor = null;
    if (failed) { this.blocked = null; this.loadBookings(); }
  }

  reassignDone(r: any) {
    this.reassignAsg = null;
    this.blocked = null;
    if (this.reassignFor) { this.markHeld(this.reassignFor, r.paName, r.date, r.time); }
    this.reassignFor = null;
  }

  // Mirrors what the server just did to this booking: confirmed, with a PA, its pending twins dismissed.
  private markHeld(booking: any, paName: string, date: string, time: string) {
    this.pendingTwins(booking).forEach((t: any) => { t.Status = 'Dismissed'; });
    booking.Status = 'Confirmed';
    booking.DoctorComment = this.doctorComment;
    booking.PaName = paName;
    booking.PaVisitDate = date || '';
    booking.PaVisitTime = time || '';
    this.expandedId = 0;
    this.selectedPAId = 0;
    this.paGuidelines = '';
    this.paTargetDate = '';
  }

  heldText(b: any): string {
    return b.PaName + (b.PaVisitDate ? ', ' + formatDay(b.PaVisitDate, 'EEE dd MMM') : '')
      + (b.PaVisitTime ? ', ' + clock12(b.PaVisitTime) : '');
  }

  // Puts the doctor's Guidelines textarea one tap away from either comment already on the
  // booking, instead of retyping — see toggleExpand() for where these two are shown.
  copyIntoGuidelines(text: string) {
    this.paGuidelines = text || '';
  }

  addCity() {
    if (!this.newCityName || !this.newCityName.trim()) {
      this.toastService.create('Enter a city name.', 'danger');
      return;
    }
    this.bookingService.addHomeCity(1, this.newCityName.trim()).subscribe(
      (res) => {
        if (res && res.IsSuccess) {
          this.newCityName = '';
          this.loadHomeCities();
          this.toastService.create('City added.');
        } else {
          this.toastService.create((res && res.Message) ? res.Message : 'Failed to add city', 'danger');
        }
      },
      (err) => { this.toastService.create('Failed to add city', 'danger'); }
    );
  }

  async removeCity(city: any) {
    const alert = await this.alertController.create({
      header: 'Remove City',
      message: 'Remove "' + city.CityName + '" from home service?',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Remove',
          handler: () => {
            this.bookingService.deleteHomeCity(city.Id).subscribe(
              (res) => {
                if (res && res.IsSuccess) {
                  this.loadHomeCities();
                  this.toastService.create('City removed.');
                }
              },
              (err) => { this.toastService.create('Failed to remove city', 'danger'); }
            );
          }
        }
      ]
    });
    await alert.present();
  }

  loadBookings() {
    if (this.usertype && this.usertype.UserType === 'PA') {
      this.loadBookingsForPA();
    } else {
      this.loadBookingsForDoctor();
    }
  }

  private loadBookingsForDoctor() {
    if (!this.doctorId) { return; }
    this.loadingController.create({ message: 'Loading bookings...' }).then((loading) => {
      loading.present();
      this.bookingService.getByDoctor(this.doctorId, null, null).subscribe(
        (res) => {
          loading.dismiss();
          if (res && res.IsSuccess) {
            this.allBookings = res.ResponseData || [];
            this.refreshCityOptions();
            this.applyFilters();
            this.openPending();
          } else {
            this.toastService.create((res && res.Message) ? res.Message : 'Failed to load bookings', 'danger');
          }
        },
        (err) => {
          loading.dismiss();
          this.toastService.create('Failed to load bookings', 'danger');
        }
      );
    });
  }

  private loadBookingsForPA() {
    if (!this.clinics || this.clinics.length === 0) { return; }
    this.loadingController.create({ message: 'Loading bookings...' }).then((loading) => {
      loading.present();
      const requests = this.clinics.map((c: any) => this.bookingService.getByClinic(c.Id, null, null));
      forkJoin(requests).subscribe(
        (results: any[]) => {
          loading.dismiss();
          let merged: any[] = [];
          for (const res of results) {
            if (res && res.IsSuccess) {
              merged = merged.concat(res.ResponseData || []);
            }
          }
          merged.sort((a, b) => b.Id - a.Id);
          this.allBookings = merged;
          this.refreshCityOptions();
          this.applyFilters();
        },
        (err) => {
          loading.dismiss();
          this.toastService.create('Failed to load bookings', 'danger');
        }
      );
    });
  }

  private refreshCityOptions() {
    const cities = this.allBookings
      .map((b: any) => (b.City || '').trim())
      .filter((c: string) => !!c);
    this.cityOptions = Array.from(new Set(cities)).sort();
  }

  toggleFilters() {
    this.filtersOpen = !this.filtersOpen;
  }

  get activeFilterCount(): number {
    let count = 0;
    if (this.selectedStatus) { count++; }
    if (this.selectedType) { count++; }
    if (this.selectedClinicId) { count++; }
    if (this.selectedCity) { count++; }
    if (this.fromDate || this.toDate) { count++; }
    return count;
  }

  get activeFilterChips(): { key: string; label: string }[] {
    const chips: { key: string; label: string }[] = [];
    if (this.selectedStatus) { chips.push({ key: 'status', label: this.selectedStatus }); }
    if (this.selectedType) { chips.push({ key: 'type', label: this.typeLabel(this.selectedType) }); }
    if (this.selectedClinicId) {
      const c = this.clinics.find((cl: any) => cl.Id === this.selectedClinicId);
      chips.push({ key: 'clinic', label: c ? c.Name : 'Clinic' });
    }
    if (this.selectedCity) { chips.push({ key: 'city', label: this.selectedCity }); }
    if (this.fromDate || this.toDate) {
      const from = this.fromDate ? this.formatShortDate(this.fromDate) : '…';
      const to = this.toDate ? this.formatShortDate(this.toDate) : '…';
      chips.push({ key: 'date', label: `${from} – ${to}` });
    }
    return chips;
  }

  private formatShortDate(iso: string): string {
    const t = formatDay(iso, 'MMM d');
    return t || iso;
  }

  removeFilterChip(key: string) {
    if (key === 'status') { this.selectedStatus = ''; }
    if (key === 'type') { this.selectedType = ''; }
    if (key === 'clinic') { this.selectedClinicId = ''; }
    if (key === 'city') { this.selectedCity = ''; }
    if (key === 'date') { this.fromDate = ''; this.toDate = ''; }
    this.applyFilters();
  }

  clearAllFilters() {
    this.selectedStatus = '';
    this.selectedType = '';
    this.selectedClinicId = '';
    this.selectedCity = '';
    this.fromDate = '';
    this.toDate = '';
    this.applyFilters();
  }

  applyFilters() {
    this.expandedId = 0;
    const search = (this.searchText || '').trim().toLowerCase();
    this.bookings = this.allBookings.filter((b: any) => {
      if (this.selectedStatus && b.Status !== this.selectedStatus) { return false; }
      if (this.selectedType && b.Type !== this.selectedType) { return false; }
      if (this.selectedClinicId && b.ClinicId !== this.selectedClinicId) { return false; }
      if (this.selectedCity && (b.City || '') !== this.selectedCity) { return false; }
      if (this.fromDate && (!b.PreferredDate || b.PreferredDate.slice(0, 10) < this.fromDate)) { return false; }
      if (this.toDate && (!b.PreferredDate || b.PreferredDate.slice(0, 10) > this.toDate)) { return false; }
      if (this.isHiddenTwin(b)) { return false; }
      if (search) {
        const haystack = ((b.ChildName || '') + ' ' + (b.FatherName || '') + ' ' + (b.Phone || '')).toLowerCase();
        if (haystack.indexOf(search) === -1) { return false; }
      }
      return true;
    });
  }

  toggleExpand(booking: any) {
    if (this.expandedId === booking.Id) {
      this.expandedId = 0;
    } else {
      this.expandedId = booking.Id;
      this.doctorComment = booking.DoctorComment || '';
      this.selectedPAId = 0;
      this.paGuidelines = '';
      this.assignVisit = emptyVisit();
      this.confirmNoPaId = 0;
      this.blocked = null;
      // Auto-fill Target Date from what the parent actually requested — the doctor can
      // still change it before assigning. Never a past day: the server refuses those.
      const pref = booking.PreferredDate ? String(booking.PreferredDate).slice(0, 10) : '';
      const t = today();
      this.paTargetDate = pref && pref >= t ? pref : t;
      this.parentAskedFor = pref && pref < t ? formatDay(pref, 'dd MMM') : '';
      if (booking.Type === 'HomeBooked' && booking.ChildId) { this.loadBookedGroup(booking); }
    }
  }

  saveComment(booking: any) {
    this.bookingService.addComment(booking.Id, this.doctorComment).subscribe(
      (res) => {
        if (res && res.IsSuccess) {
          booking.DoctorComment = this.doctorComment;
          this.toastService.create('Comment saved.');
        }
      },
      (err) => { this.toastService.create('Failed to save comment', 'danger'); }
    );
  }

  confirmBooking(booking: any, doneMessage?: string) {
    this.confirmNoPaId = 0;
    this.bookingService.confirm(booking.Id, this.doctorComment).subscribe(
      (res) => {
        if (res && res.IsSuccess) {
          // The server dismisses this request's pending twins; mirror that locally.
          this.pendingTwins(booking).forEach((t: any) => { t.Status = 'Dismissed'; });
          booking.Status = 'Confirmed';
          booking.DoctorComment = this.doctorComment;
          this.expandedId = 0;
          this.toastService.create(doneMessage || 'Booking confirmed.');
        } else {
          this.toastService.create((res && res.Message) ? res.Message : 'Failed to confirm', 'danger');
        }
      },
      (err) => { this.toastService.create('Failed to confirm booking', 'danger'); }
    );
  }

  async cancelBooking(booking: any) {
    const alert = await this.alertController.create({
      header: 'Cancel Booking',
      message: 'Are you sure you want to cancel this booking?' + (booking.PaName ? ' ' + booking.PaName + ' has this visit.' : ''),
      buttons: [
        { text: 'No', role: 'cancel' },
        {
          text: 'Yes, Cancel',
          handler: () => {
            this.bookingService.cancel(booking.Id, this.doctorComment).subscribe(
              (res) => {
                if (res && res.IsSuccess) {
                  this.pendingTwins(booking).forEach((t: any) => { t.Status = 'Dismissed'; });
                  booking.Status = 'Cancelled';
                  booking.DoctorComment = this.doctorComment;
                  booking.PaName = '';
                  this.expandedId = 0;
                  // The server says what happened to the PA's visit: cancelled too, or still with the PA.
                  const text = res.Message || 'Booking cancelled.';
                  this.toastService.create(text, text.indexOf('still has') >= 0 ? 'warning' : 'success', false, text.length > 40 ? 8000 : 3000);
                } else {
                  this.toastService.create((res && res.Message) ? res.Message : 'Failed to cancel', 'danger');
                }
              },
              (err) => { this.toastService.create('Failed to cancel booking', 'danger'); }
            );
          }
        }
      ]
    });
    await alert.present();
  }

  // Silent close: no parent notification. For bookings already handled outside this page.
  async dismissBooking(booking: any) {
    const alert = await this.alertController.create({
      header: 'Dismiss Booking',
      message: 'Remove this booking from the list without notifying the parent?',
      buttons: [
        { text: 'No', role: 'cancel' },
        {
          text: 'Dismiss',
          handler: () => {
            this.bookingService.dismiss(booking.Id, this.doctorComment).subscribe(
              (res) => {
                if (res && res.IsSuccess) {
                  booking.Status = 'Dismissed';
                  this.expandedId = 0;
                  this.applyFilters();
                  this.toastService.create('Booking dismissed.');
                } else {
                  this.toastService.create((res && res.Message) ? res.Message : 'Failed to dismiss', 'danger');
                }
              },
              (err) => { this.toastService.create('Failed to dismiss booking', 'danger'); }
            );
          }
        }
      ]
    });
    await alert.present();
  }

  openLocation(location: string) {
    if (location) { window.open(location, '_system'); }
  }

  // Booking.Phone is stored as a plain local number with no CountryCode field (unlike
  // User, which has one) — defaults to Pakistan's 92, same assumption
  // PAAssignmentController.ToWhatsAppNumber falls back to server-side. Strips a leading
  // 0 and any non-digits, and leaves an already-international number (already starts
  // with 92) alone instead of double-prefixing it.
  private toWhatsAppNumber(phone: string): string {
    if (!phone) { return ''; }
    let digits = phone.replace(/\D/g, '');
    digits = digits.replace(/^0+/, '');
    if (!digits) { return ''; }
    if (digits.startsWith('92')) { return digits; }
    return '92' + digits;
  }

  openParentWhatsApp(booking: any) {
    const mobile = this.toWhatsAppNumber(booking.Phone);
    if (!mobile) {
      this.toastService.create('No phone number on this booking.', 'danger');
      return;
    }
    const url = (this.platform.is('android') || this.platform.is('ios'))
      ? `whatsapp://send?phone=${mobile}`
      : `https://web.whatsapp.com/send?phone=${mobile}`;
    window.open(url, '_system');
  }

  statusColor(status: string): string {
    if (status === 'Confirmed') { return 'success'; }
    if (status === 'Cancelled') { return 'danger'; }
    return 'warning';
  }

  typeColor(type: string): string {
    return type === 'HomeBooked' ? 'tertiary' : 'primary';
  }

  typeLabel(type: string): string {
    return type === 'HomeBooked' ? 'Home' : 'Clinic';
  }
}
