import React from 'react';
import StatusBadge from '@/components/ui/StatusBadge';

// TODO: Integrate with Campus IMS Central Calendar API for synchronization with academic and maintenance schedules

interface CalendarTask {
  id: string;
  title: string;
  dueDate: string;
  module: string;
  status: 'pending' | 'overdue';
}

const upcomingTasks: CalendarTask[] = [
  {
    id: '1',
    title: 'Restock Cement Supply',
    dueDate: 'Sep 20',
    module: 'Civil',
    status: 'pending',
  },
  {
    id: '2',
    title: 'Quarterly Wire Audit',
    dueDate: 'Sep 25',
    module: 'Electrical',
    status: 'pending',
  },
  {
    id: '3',
    title: 'Replace PVC Fittings',
    dueDate: 'Oct 1',
    module: 'Plumbing',
    status: 'overdue',
  },
];

const dayHeaders = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// 35 cells: 1 leading empty cell (Sep 1 is Tuesday), days 1-30, 4 trailing empty cells
const calendarCells: (number | null)[] = [
  null,
  ...Array.from({ length: 30 }, (_, i) => i + 1),
  null,
  null,
  null,
  null,
];

export default function CalendarPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Shared Calendar</h1>
        <p className="text-sm text-gray-500">
          Schedule replenishment tasks and view upcoming events
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Calendar View (2 columns on large screens) */}
        <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-semibold text-gray-900">September 2026</h2>
            <div className="flex items-center space-x-2">
              <span className="inline-flex items-center px-2.5 py-1 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                Month View
              </span>
            </div>
          </div>

          {/* Day Headers */}
          <div className="grid grid-cols-7 gap-px mb-2 text-center text-xs font-semibold uppercase tracking-wider text-gray-500">
            {dayHeaders.map((day) => (
              <div key={day} className="py-2">
                {day}
              </div>
            ))}
          </div>

          {/* 35 Calendar Cells Grid */}
          <div className="grid grid-cols-7 gap-px bg-gray-200 border border-gray-200 rounded-lg overflow-hidden">
            {calendarCells.map((day, index) => {
              const isToday = day === 16;

              return (
                <div
                  key={index}
                  className="h-12 bg-white border border-gray-100 flex items-center justify-center text-sm"
                >
                  {day !== null ? (
                    isToday ? (
                      <span className="w-8 h-8 rounded-full bg-blue-500 text-white flex items-center justify-center font-medium shadow-sm">
                        {day}
                      </span>
                    ) : (
                      <span className="text-gray-700">{day}</span>
                    )
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        {/* Upcoming Tasks Sidebar (1 column on large screens) */}
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Upcoming Tasks</h2>
            <div className="space-y-3">
              {upcomingTasks.map((task) => (
                <div
                  key={task.id}
                  className="p-3 rounded-lg border border-gray-200 bg-gray-50/60 hover:bg-gray-50 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-medium text-gray-900">{task.title}</h3>
                    <StatusBadge status={task.status} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-gray-500">
                    <span>Module: {task.module}</span>
                    <span>Due: {task.dueDate}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-gray-200">
            <button
              type="button"
              className="w-full inline-flex items-center justify-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors"
            >
              Create Reminder
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
