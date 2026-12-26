"use client"

import { useState } from "react"
import { LogOut } from "lucide-react"
import { signOutCustomer } from "@/app/(store)/account/actions"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"

export function CustomerSignOut({ className = "", onOpen }: { className?: string; onOpen?: () => void }) {
  const [open, setOpen] = useState(false)
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger className={className} onClick={onOpen}><LogOut size={18} aria-hidden="true" />Sign out</DialogTrigger>
    <DialogContent className="rd41-signout-modal" overlayClassName="rd41-signout-overlay">
      <div className="rd41-modal-head"><span className="rd41-modal-symbol"><LogOut size={22} /></span><DialogTitle>Sign out of Marketa?</DialogTitle><DialogDescription>You can sign in again whenever you are ready. Your basket will be kept on this device.</DialogDescription></div>
      <div className="rd41-modal-actions"><DialogClose className="rd41-secondary-button">Stay signed in</DialogClose><form action={signOutCustomer}><button className="rd41-primary-button" type="submit">Sign out</button></form></div>
    </DialogContent>
  </Dialog>
}
