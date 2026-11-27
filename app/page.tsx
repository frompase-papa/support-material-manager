import { AuthProvider } from "@/app/components/AuthProvider";
import { StudyDashboard } from "@/app/components/StudyDashboard";

/** トップ画面＝タブレット記録 */
export default function Home() {
  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <AuthProvider>
        <StudyDashboard />
      </AuthProvider>
    </main>
  );
}
