import { Component, Input, OnInit } from '@angular/core';
import { ModalController, Platform } from '@ionic/angular';
import { ChildService } from 'src/app/services/child.service';
import { openReadyText, telNumber } from 'src/app/members/alert/alert-send';
import { dayOf, formatInstant, today } from 'src/app/shared/time';

// Opens the "Send app login" sheet (SEND_APP_LOGIN_SPEC.md).
export async function openAppLogin(modalCtrl: ModalController, childId: any, name: string): Promise<void> {
  const modal = await modalCtrl.create({
    component: AppLoginComponent, // tslint:disable-line:no-use-before-declare
    cssClass: 'app-login-modal',
    componentProps: { childId, name }
  });
  await modal.present();
}

// The API writes the message; this sheet only shows it. It holds a password, so it is never logged or stored.
@Component({
  selector: 'app-app-login',
  templateUrl: './app-login.component.html',
  styleUrls: ['./app-login.component.scss']
})
export class AppLoginComponent implements OnInit {
  @Input() childId: any;
  @Input() name: string;

  login: any = null;
  error = '';
  notice = '';
  sendError = '';
  emailing = false;

  constructor(private modalCtrl: ModalController, private childService: ChildService, private platform: Platform) {}

  ngOnInit() { this.load(); }

  load() {
    this.error = '';
    this.childService.getAppLogin(this.childId).subscribe(
      res => {
        if (res && res.IsSuccess && res.ResponseData) { this.login = res.ResponseData; }
        else { this.error = (res && res.Message) || 'Could not prepare the message. Please try again.'; }
      },
      () => { this.error = 'Could not prepare the message. Check your internet and try again.'; }
    );
  }

  get number(): string { return telNumber(this.login.MobileNumber, this.login.CountryCode); }

  stamp(word: string, at: any): string {
    if (!at) { return 'Never sent'; }
    return word + ' ' + (dayOf(at) === today() ? 'today, ' + formatInstant(at, 'h:mm a') : formatInstant(at, 'd MMM yyyy'));
  }

  sendWhatsApp() {
    this.sendError = '';
    openReadyText(this.platform, 'whatsapp', this.login);
    this.notice = 'WhatsApp opens with this message ready. Press send there.';
    // Only a note of the time: a failure here must not stop the message.
    this.childService.appLoginWhatsAppOpened(this.childId).subscribe(
      res => { if (res && res.IsSuccess) { this.login.WhatsAppOpenedAt = res.ResponseData; } },
      () => {}
    );
  }

  sendEmail() {
    if (this.emailing || !this.login.Email) { return; }
    this.emailing = true;
    this.notice = '';
    this.sendError = '';
    this.childService.sendAppLoginEmail(this.childId).subscribe(
      res => {
        this.emailing = false;
        if (res && res.IsSuccess) {
          this.login.EmailSentAt = res.ResponseData;
          this.notice = 'Email sent to ' + this.login.Email;
        } else {
          this.sendError = (res && res.Message) || 'The email could not be sent. Please try again.';
        }
      },
      () => {
        this.emailing = false;
        this.sendError = 'No answer from the server, so the email may not have gone. Check your internet and try again.';
      }
    );
  }

  close() { this.modalCtrl.dismiss(); }
}
