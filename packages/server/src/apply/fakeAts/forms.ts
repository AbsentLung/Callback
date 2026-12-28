export type FieldKind =
  | 'text' | 'email' | 'tel' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'file' | 'custom'
  // Stand-ins for the ATSs' own widgets (widgets.ts).
  | 'reactSelect' | 'autocomplete' | 'yesNo';

export const widgetKinds: readonly FieldKind[] = ['reactSelect', 'autocomplete', 'yesNo'];

export type Field = {
  name: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  options?: string[];
};

export type Step = { title: string; fields: Field[] };

// noForm mimics Ashby and Greenhouse's newer boards: no <form> tag, fields with an id but no name, aria-required.
// widgets uses stand-ins for Greenhouse's react-select and Ashby's autocomplete and Yes/No buttons.
export const variants = ['standard', 'captcha', 'login', 'unsupported', 'noForm', 'widgets'] as const;
export type Variant = (typeof variants)[number];

const contact: Step = {
  title: 'Your details',
  fields: [
    { name: 'firstName', label: 'First name', kind: 'text', required: true },
    { name: 'lastName', label: 'Last name', kind: 'text', required: true },
    { name: 'email', label: 'Email', kind: 'email', required: true },
    { name: 'phone', label: 'Phone', kind: 'tel', required: false },
    { name: 'resume', label: 'Resume', kind: 'file', required: true },
    { name: 'coverLetter', label: 'Cover letter', kind: 'file', required: false },
  ],
};

const questions: Step = {
  title: 'A few questions',
  fields: [
    { name: 'whyUs', label: 'Why do you want to work here?', kind: 'textarea', required: true },
    {
      name: 'years', label: 'Years of professional experience', kind: 'select', required: true,
      options: ['0-2', '3-5', '6-9', '10+'],
    },
    {
      name: 'authorized', label: 'Are you authorized to work in the US?', kind: 'radio', required: true,
      options: ['Yes', 'No'],
    },
    { name: 'referral', label: 'How did you hear about us?', kind: 'text', required: false },
  ],
};

const finalStep: Step = {
  title: 'Almost done',
  fields: [
    { name: 'salary', label: 'Desired salary', kind: 'text', required: false },
    { name: 'consent', label: 'I agree to the privacy policy', kind: 'checkbox', required: true },
  ],
};

// A required control that isn't a native input, like the custom pickers some ATSes use.
const unsupportedStep: Step = {
  ...questions,
  fields: [
    ...questions.fields,
    {
      name: 'startDate', label: 'Earliest start date', kind: 'custom', required: true,
      options: ['Immediately', 'In 2 weeks', 'In a month'],
    },
  ],
};

const widgetStep: Step = {
  title: 'Where you work',
  fields: [
    {
      name: 'country', label: 'What is your current country of residence?', kind: 'reactSelect', required: true,
      options: ['Canada', 'Germany', 'Netherlands', 'New Zealand', 'United Kingdom', 'United States'],
    },
    {
      name: 'location', label: 'Where do you plan on working from?', kind: 'autocomplete', required: true,
      options: ['London, United Kingdom', 'Netherlands', 'New York City, New York, United States', 'New Zealand'],
    },
    { name: 'onsite', label: 'Can you work from our office five days a week?', kind: 'yesNo', required: true, options: ['Yes', 'No'] },
  ],
};

export function stepsFor(variant: Variant): Step[] {
  if (variant === 'unsupported') return [contact, unsupportedStep, finalStep];
  if (variant === 'widgets') return [contact, widgetStep, finalStep];
  return [contact, questions, finalStep];
}

export function isVariant(value: string): value is Variant {
  return (variants as readonly string[]).includes(value);
}
