/**
 * Keeps Stock Registry custom calendar events mirrored in the SuperApp Global
 * Calendar. The local store (calendar-store.ts) stays the source for module-only
 * data (recurrence, completion, recycle bin); SuperApp holds the shared,
 * campus-visible copy, linked by CalendarEventRecord.centralEventId.
 *
 * Every function is a no-op when the integration is not configured, so the
 * module keeps working offline and in tests. When it is configured, failures
 * throw CentralCalendarError and callers must not change local state.
 */

import type { CalendarEventRecord } from './calendar-store';
import {
  RELATED_ENTITY_TYPE,
  allDayWindow,
  cancelCentralEvent,
  createCentralEvent,
  describeTask,
  isCentralCalendarConfigured,
  updateCentralEvent,
} from './superapp-calendar';
import type { CentralEventInput } from './superapp-calendar';

type PublishableFields = Pick<CalendarEventRecord, 'id' | 'title' | 'targetDate' | 'recurrence' | 'status'>;

/** Creates the central copy of an event. Returns its central id, or null when disabled. */
export async function publishCalendarEvent(event: PublishableFields): Promise<string | null> {
  if (!isCentralCalendarConfigured()) return null;
  const created = await createCentralEvent({
    title: event.title,
    description: describeTask(event.recurrence, event.status),
    ...allDayWindow(event.targetDate),
    relatedEntityType: RELATED_ENTITY_TYPE,
    relatedEntityId: event.id,
  });
  return created.id;
}

/**
 * Pushes the given new values to the central copy. If the event was never
 * published (created while the integration was off), it is published now and
 * the new central id is returned.
 */
export async function syncCalendarEventUpdate(
  event: CalendarEventRecord,
  next: PublishableFields
): Promise<string | null> {
  if (!isCentralCalendarConfigured()) return event.centralEventId ?? null;
  if (!event.centralEventId) return publishCalendarEvent(next);

  const changes: Partial<CentralEventInput> = {};
  if (next.title !== event.title) changes.title = next.title;
  if (next.targetDate !== event.targetDate) Object.assign(changes, allDayWindow(next.targetDate));
  if (next.recurrence !== event.recurrence || next.status !== event.status) {
    changes.description = describeTask(next.recurrence, next.status);
  }
  if (Object.keys(changes).length > 0) {
    await updateCentralEvent(event.centralEventId, changes);
  }
  return event.centralEventId;
}

/** Cancels the central copy (SuperApp soft delete). */
export async function withdrawCalendarEvent(event: CalendarEventRecord): Promise<void> {
  if (!isCentralCalendarConfigured() || !event.centralEventId) return;
  await cancelCentralEvent(event.centralEventId);
}
