import { useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { useLanguage } from '../context/LanguageContext.jsx'
import { Button } from './ui/Button'
import { Modal } from './ui/Modal'

export default function LogoutButton({ className = '' }) {
  const { signOut } = useAuth()
  const { t } = useLanguage()
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)

  const handleConfirm = async () => {
    setIsConfirmOpen(false)
    await signOut()
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setIsConfirmOpen(true)}
        className={className}
      >
        {t('signOut')}
      </Button>

      <Modal
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        title={t('logoutConfirmTitle')}
        size="sm"
      >
        <p className="text-sm text-muted-foreground mb-6">
          {t('logoutConfirmMessage')}
        </p>
        <div className="flex justify-end gap-3">
          <Button variant="outline" size="sm" onClick={() => setIsConfirmOpen(false)}>
            {t('cancel')}
          </Button>
          <Button
            size="sm"
            onClick={handleConfirm}
            className="bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-500"
          >
            {t('confirmLogout')}
          </Button>
        </div>
      </Modal>
    </>
  )
}
