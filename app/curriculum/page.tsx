import { AuthProvider } from "@/app/components/AuthProvider";
import AttendanceCalendar from "@/app/components/AttendanceCalendar";

/** 本日のカリキュラム（カリキュラム／タブレットの振り分け・教材選定） */
export default function CurriculumPage() {
  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <AuthProvider>
        <AttendanceCalendar />
      </AuthProvider>
    </main>
  );
}
