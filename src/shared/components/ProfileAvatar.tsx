import { useState } from 'react'
import type { GoogleUser } from '../../integrations/google/identity'

export function ProfileAvatar({ user }: { user: GoogleUser | null }) {
  const [failedPicture, setFailedPicture] = useState<string | null>(null)
  const picture = user?.picture
  const initial = (user?.name?.trim() || user?.email || '?').charAt(0).toLocaleUpperCase('fr-FR')
  return (
    <span className="account-avatar" aria-hidden="true">
      {picture && failedPicture !== picture ? (
        <img
          src={picture}
          alt=""
          referrerPolicy="no-referrer"
          decoding="async"
          onError={() => setFailedPicture(picture)}
        />
      ) : (
        initial
      )}
    </span>
  )
}
