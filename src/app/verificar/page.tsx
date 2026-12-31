import VerifyEmail from '@/components/auth/VerifyEmail'
export const dynamic='force-dynamic'
export default async function Page({searchParams}:{searchParams:Promise<{token?:string}>}){
 const p=await searchParams;return <VerifyEmail token={p.token||''}/>
}
