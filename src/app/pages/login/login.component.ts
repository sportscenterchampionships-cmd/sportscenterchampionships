import { Component, EventEmitter, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

export interface LoginCredentials {
  email: string;
  password: string;
}

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css'],
})
export class LoginComponent {
  @Output() submitted = new EventEmitter<LoginCredentials>();

  private router = inject(Router);

  email = '';
  password = '';
  loading = false;
  error: string | null = null;

  loginWithEmail(): void {
    this.error = null;
    const trimmedEmail = this.email.trim();

    if (!trimmedEmail || !this.password) {
      this.error = 'Introduce tu email y contraseña.';
      return;
    }

    this.loading = true;
    this.submitted.emit({ email: trimmedEmail, password: this.password });
    this.loading = false;
    this.router.navigate(['/dashboard']);
  }

  goToOnboarding(): void {
    this.router.navigate(['/user-profile']);
  }
}
