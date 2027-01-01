import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { defaultAvailability } from '../../core/logic/availability';
import { DayAvailability } from '../../models/app.interface';

@Component({
  selector: 'app-team-availability',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './team-availability.component.html',
  styleUrls: ['./team-availability.component.css'],
})
export class TeamAvailabilityComponent {
  /** Se edita directamente sobre este array: pasa siempre una copia. */
  @Input() days: DayAvailability[] = defaultAvailability();
  @Output() availabilityChange = new EventEmitter<DayAvailability[]>();

  onChange(): void {
    this.availabilityChange.emit(this.days);
  }
}
