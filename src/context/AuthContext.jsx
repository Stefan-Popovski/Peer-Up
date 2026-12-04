import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [loading, setLoading] = useState(true)

  const loadProfile = useCallback(async (authUser) => {
    const userId = authUser?.id
    if (!supabase || !userId) {
      setProfile(null)
      return
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()

    if (error) {
      console.error('Error loading profile:', error)
      setProfile(null)
      return
    }

    if (data) {
      setProfile(data)
      return
    }

    // No profile yet. Happens when email confirmation is on: at sign-up there is
    // no session, so the profile insert in signUp() is blocked. Create it now,
    // on the first login, from the name saved with the account.
    const { data: created, error: createError } = await supabase
      .from('profiles')
      .upsert({
        id: userId,
        email: authUser.email,
        full_name: authUser.user_metadata?.full_name || '',
        role: 'student',
      }, { onConflict: 'id' })
      .select()
      .maybeSingle()

    if (createError) {
      console.error('Error creating profile:', createError)
      setProfile(null)
      return
    }

    setProfile(created || null)
  }, [])

  const loadAdminStatus = useCallback(async (email) => {
    if (!supabase || !email) {
      setIsAdmin(false)
      return false
    }

    const { data, error } = await supabase
      .from('admin_emails')
      .select('email')
      .eq('email', email)
      .maybeSingle()

    if (error) {
      console.error('Error checking admin status:', error)
      setIsAdmin(false)
      return false
    }

    const admin = !!data
    setIsAdmin(admin)
    return admin
  }, [])

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setUser(session?.user || null)

      await Promise.all([
        loadProfile(session?.user),
        loadAdminStatus(session?.user?.email),
      ])

      setLoading(false)
    })

    const {
      data: listener,
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      setUser(session?.user || null)

      await Promise.all([
        loadProfile(session?.user),
        loadAdminStatus(session?.user?.email),
      ])
    })

    return () => listener.subscription.unsubscribe()
  }, [loadProfile, loadAdminStatus])

  const signUp = async ({ email, password, fullName, role }) => {
    if (!supabase) {
      return {
        data: null,
        error: new Error('Supabase is not configured.'),
      }
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          role,
        },
      },
    })

    if (error) return { data, error }

    if (data?.user) {
      const { error: profileError } = await supabase
        .from('profiles')
        .upsert({
          id: data.user.id,
          email: data.user.email,
          full_name: fullName,
          role: role || 'student',
        }, { onConflict: 'id' })

      if (profileError) {
        console.warn('Could not insert profile record immediately:', profileError.message)
      }
    }

    return { data, error }
  }

  const signIn = async ({ email, password }) => {
    if (!supabase) {
      return {
        data: null,
        error: new Error('Supabase is not configured.'),
      }
    }

    return await supabase.auth.signInWithPassword({
      email,
      password,
    })
  }

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut()
    }
  }

  const value = {
    user,
    profile,
    isAdmin,
    loading,
    signUp,
    signIn,
    signOut,
    refreshProfile: () => loadProfile(user),
    checkIsAdmin: loadAdminStatus,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)

  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }

  return ctx
}