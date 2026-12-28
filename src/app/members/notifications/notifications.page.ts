import { Component } from '@angular/core';
import { IonInfiniteScroll, LoadingController } from '@ionic/angular';
import { ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { Storage } from '@ionic/storage';
import { environment } from 'src/environments/environment.prod';
import { ToastService } from 'src/app/shared/toast.service';
import { NotificationService } from 'src/app/services/notification.service';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-notifications',
  templateUrl: './notifications.page.html',
  styleUrls: ['./notifications.page.scss'],
})
export class NotificationsPage {
  @ViewChild(IonInfiniteScroll, { static: false }) infiniteScroll: IonInfiniteScroll;

  notifications: any[] = [];
  // The backend endpoint returns the full doctor history in one call (no server-side
  // paging support today) — visibleNotifications renders only a growing slice of it,
  // so the DOM/change-detection cost scales with what's actually on screen, not with
  // total notification history. Backend-side paging is a follow-up, not done here.
  visibleNotifications: any[] = [];
  doctorId: number = 0;
  initialLoading = true;

  constructor(
    public loadingController: LoadingController,
    private router: Router,
    private storage: Storage,
    private toastService: ToastService,
    private notificationService: NotificationService,
  ) {}

  ionViewWillEnter() {
    this.storage.get(environment.DOCTOR_Id).then((doctorId) => {
      this.doctorId = doctorId || 0;
      this.loadNotifications();
    });
  }

  loadNotifications() {
    if (!this.doctorId) { return; }
    this.loadingController.create({ message: 'Loading...' }).then((loading) => {
      loading.present();
      this.notificationService.getByDoctor(this.doctorId).subscribe(
        (res) => {
          loading.dismiss();
          this.initialLoading = false;
          if (res && res.IsSuccess) {
            this.notifications = res.ResponseData || [];
            this.visibleNotifications = this.notifications.slice(0, PAGE_SIZE);
            if (this.infiniteScroll) { this.infiniteScroll.disabled = this.visibleNotifications.length >= this.notifications.length; }
          } else {
            this.toastService.create('Failed to load notifications', 'danger');
          }
        },
        (err) => {
          loading.dismiss();
          this.initialLoading = false;
          this.toastService.create('Failed to load notifications', 'danger');
        }
      );
    });
  }

  loadMore(event: any) {
    const next = this.notifications.slice(this.visibleNotifications.length, this.visibleNotifications.length + PAGE_SIZE);
    this.visibleNotifications = this.visibleNotifications.concat(next);
    event.target.complete();
    if (this.visibleNotifications.length >= this.notifications.length) {
      event.target.disabled = true;
    }
  }

  trackByNotificationId(_index: number, n: any): any {
    return n.Id;
  }

  // A refused-at-home row is "waiting" while its refusal is Pending. RefusalStatus comes from the
  // API; when no refusal could be matched it is empty, and the row keeps the old waiting look.
  isRefusalWaiting(n: any): boolean {
    return n.Type === 'PaRefusal' && (!n.RefusalStatus || n.RefusalStatus === 'Pending');
  }

  // A report that ended because the visit moved on (PA_ASSIGN_FIXES_SPEC.md R1).
  movedText(n: any): string {
    return n.RefusalStatus === 'Reassigned' ? 'Reassigned to another PA'
      : n.RefusalStatus === 'Moved' ? 'Moved to another date or time'
      : n.RefusalStatus === 'Closed' ? 'Closed, nothing to decide' : '';
  }

  // The pill carries the call to action, so the text drops "Tap to ..."; once
  // decided, "reports" reads "reported".
  refusalMessage(n: any): string {
    let msg = (n.Message || '').replace(' Tap to approve or reject.', '').replace(' Tap to reverse or reassign the visit.', '');
    if (!this.isRefusalWaiting(n)) {
      msg = msg.replace(' reports the family refused.', ' reported the family refused.');
    }
    return msg;
  }

  tapNotification(n: any) {
    if (!n.IsRead) {
      this.notificationService.markRead(n.Id).subscribe(
        (res) => {
          n.IsRead = true;
          this.notificationService.unreadCountChanged$.next();
        },
        (err) => {}
      );
    }
    if (n.Type === 'PaRefusal') {
      // Waiting: the decision is made on the Tracking page. Decided: nothing left to decide,
      // so open the patient instead.
      if (!this.isRefusalWaiting(n) && n.ChildId) {
        this.router.navigate(['/members/child/vaccine', n.ChildId]);
      } else {
        this.router.navigate(['/members/doctor/pa-assignment-tracking']);
      }
      return;
    }
    // A PA cancel is final (task released, no request to accept), so the doctor's next step is
    // assigning the child again from the Give page. A PA move (family asked) opens the same patient.
    if ((n.Type === 'PaCancelled' || n.Type === 'PaMoved') && n.ChildId) {
      this.router.navigate(['/members/child/vaccine', n.ChildId]);
      return;
    }
    // S1: a PA ungive the server refused. Nothing to approve; the doctor opens the patient to ungive it if the PA was right.
    if (n.Type === 'UngiveRefused' && n.ChildId) {
      this.router.navigate(['/members/child/vaccine', n.ChildId]);
      return;
    }
    if (n.BookingId) {
      this.router.navigate(['/members/bookings'], { queryParams: { open: n.BookingId } });
    }
  }

  markAllRead() {
    this.notificationService.markAllReadDoctor(this.doctorId).subscribe(
      (res) => {
        if (res && res.IsSuccess) {
          var i: number;
          for (i = 0; i < this.notifications.length; i++) {
            this.notifications[i].IsRead = true;
          }
          this.toastService.create('All marked as read.');
          this.notificationService.unreadCountChanged$.next();
        }
      },
      (err) => { this.toastService.create('Failed to mark all read', 'danger'); }
    );
  }

  unreadCount(): number {
    var count = 0;
    var i: number;
    for (i = 0; i < this.notifications.length; i++) {
      if (!this.notifications[i].IsRead) { count++; }
    }
    return count;
  }
}
