"use client"

import { Eye, EyeOff } from "lucide-react"
import { useState, type ComponentProps } from "react"
import { Input } from "@/components/ui/input"

export function MusePasswordInput(props: ComponentProps<typeof Input>) {
  const [visible, setVisible] = useState(false)
  return <>
    <Input {...props} type={visible ? "text" : "password"} />
    <button type="button" className="pw-toggle" aria-label={visible ? "Hide password" : "Show password"}
      aria-pressed={visible} aria-controls={props.id} disabled={props.disabled}
      onClick={() => setVisible(value => !value)}>
      {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
    </button>
  </>
}
