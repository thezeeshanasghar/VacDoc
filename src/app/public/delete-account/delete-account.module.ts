import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { AuthUiModule } from '../auth-ui/auth-ui.module';
import { DeleteAccountPage } from './delete-account.page';

@NgModule({
  imports: [AuthUiModule, RouterModule.forChild([{ path: '', component: DeleteAccountPage }])],
  declarations: [DeleteAccountPage]
})
export class DeleteAccountPageModule {}
