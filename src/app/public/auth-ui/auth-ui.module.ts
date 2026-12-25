import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { AuthShellComponent } from './auth-shell.component';

@NgModule({
  imports: [CommonModule, IonicModule],
  declarations: [AuthShellComponent],
  exports: [AuthShellComponent, CommonModule, FormsModule, IonicModule]
})
export class AuthUiModule {}
