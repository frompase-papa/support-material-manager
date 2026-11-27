import { redirect } from "next/navigation";

/** 旧URL。トップ（タブレット記録）へ移動する */
export default function Page() {
  redirect("/");
}
