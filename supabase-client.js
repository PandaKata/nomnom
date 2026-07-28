const SUPABASE_URL = 'https://adamznrxyycyyxmxhbty.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_t-md_CF_4Q2USEdZu_qByg_vAkTQ-_n';

window.nomnomDb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

window.ensureNomnomUser = async () => {
  const { data: { session } } = await window.nomnomDb.auth.getSession();
  if (session?.user) return session.user;
  const { data, error } = await window.nomnomDb.auth.signInAnonymously();
  if (error) throw error;
  return data.user;
};
