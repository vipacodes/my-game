import AdminPage from "../page";

export const dynamic = "force-dynamic";

export default async function MoneyAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  return AdminPage({ searchParams: Promise.resolve({ ...sp, view: "money" }) });
}
