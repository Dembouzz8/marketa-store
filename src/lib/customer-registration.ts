// These bounds match the existing customer profile contract.
export function validateCustomerProfile(fullName: unknown, phoneValue: unknown) {
  const full_name = typeof fullName === "string" ? fullName.trim() : ""
  const phone = typeof phoneValue === "string" ? phoneValue.trim() : ""
  const errors: { full_name?: string; phone?: string } = {}
  if (!full_name) errors.full_name = "Enter your full name."
  else if (full_name.length > 120) errors.full_name = "Full name must be 120 characters or fewer."
  if (!phone) errors.phone = "Enter your phone number."
  else if (phone.length > 32) errors.phone = "Phone number must be 32 characters or fewer."
  return { values: { full_name, phone }, errors }
}

// Existing profile editing only trims and bounds phone text. New registrations
// additionally accept Nigerian mobile numbers or an explicit international number.
export function validateRegistrationProfile(fullName: unknown, phoneValue: unknown) {
  const result = validateCustomerProfile(fullName, phoneValue)
  const compact = result.values.phone.replace(/[\s().-]/g, "")
  const phone = /^0[789]\d{9}$/.test(compact) ? `+234${compact.slice(1)}`
    : /^234[789]\d{9}$/.test(compact) ? `+${compact}` : compact
  if (!result.errors.phone && !/^\+[1-9]\d{7,14}$/.test(phone)) {
    result.errors.phone = "Enter a Nigerian mobile number or an international number starting with +."
  }
  return { values: { full_name: result.values.full_name, phone }, errors: result.errors }
}

export function registrationProfileMetadata(metadata: unknown) {
  if (!metadata || typeof metadata !== "object") return null
  const candidate = (metadata as Record<string, unknown>).marketa_customer_registration
  if (!candidate || typeof candidate !== "object") return null
  const value = candidate as Record<string, unknown>
  if (value.version !== 1) return null
  const result = validateRegistrationProfile(value.full_name, value.phone)
  return Object.keys(result.errors).length ? null : result.values
}
