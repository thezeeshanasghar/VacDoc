import { Component, Input, ViewEncapsulation } from '@angular/core';

// Header + white sheet shared by sign-up, first clinic and account deletion.
// Spec: DOCTOR_SIGNUP_DELETE_SPEC.md. Styles are global on purpose (vf- prefix): the fields are projected in.
@Component({
  selector: 'app-auth-shell',
  templateUrl: './auth-shell.component.html',
  styleUrls: ['./auth-shell.component.scss'],
  encapsulation: ViewEncapsulation.None
})
export class AuthShellComponent {
  @Input() heading = '';
  @Input() sub = '';
  // 1 = account, 2 = clinic, 3 = both done, 0 = no steps shown
  @Input() step = 0;
}
