import PasswordReset from '@/components/auth/PasswordReset'
export const dynamic='force-dynamic'
export default async function Page({searchParams}:{searchParams:Promise<{token?:string}>}){const p=await searchParams;return <PasswordReset mode="reset" token={p.token||''}/>}
