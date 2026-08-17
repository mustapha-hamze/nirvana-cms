import mongoose from 'mongoose'
import { ROLE_VALUES, APP_SCOPED_ROLES, ROLES } from '../constants/roles.js'
import { passwordHashPlugin } from '../utils/passwordHashPlugin.js'
import { softDeletePlugin } from '../utils/softDeletePlugin.js'

export interface UserDoc extends mongoose.Document {
  email: string;
  contactEmail?: string;
  password: string;
  name: string;
  role: string;
  status: 'active' | 'inactive';
  // Populated with `.populate('applications', 'name')` in some code paths
  // (see middleware/auth.js) and left as plain ObjectIds in others — kept
  // loose rather than modeling both shapes.
  applications: any[];
  isDeleted: boolean;
  comparePassword: (candidate: string) => Promise<boolean>;
}

const userSchema = new mongoose.Schema<UserDoc>(
  {
    // Staff: plain email. WebsiteUser: "[applicationId]-[email]" for tenant
    // uniqueness — this makes `email` unusable as a guest's displayable
    // contact address (see contactEmail below).
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // WebsiteUser only: the guest's real, unprefixed email — what
    // reservationController shows admins instead of the tenant-namespaced
    // login key. Unset for staff roles, which display `email` directly.
    contactEmail: { type: String, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    name: { type: String, required: true, trim: true },
    role: { type: String, enum: ROLE_VALUES, required: true },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    // SuperAdmin → empty array. All other roles → at least one application.
    // WebsiteUser → exactly one application (email key is scoped to it).
    applications: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Application' }],
  },
  { timestamps: true },
)

userSchema.pre('validate', function enforceApplicationRule() {
  if (!APP_SCOPED_ROLES.includes(this.role as (typeof APP_SCOPED_ROLES)[number])) return

  if (!this.applications || this.applications.length === 0) {
    this.invalidate('applications', 'at least one application is required for this role')
  }

  if (this.role === ROLES.WEBSITE_USER && this.applications.length > 1) {
    this.invalidate('applications', 'WebsiteUser can only belong to one application')
  }
})

userSchema.plugin(passwordHashPlugin)
userSchema.plugin(softDeletePlugin)

export default mongoose.model<UserDoc>('User', userSchema)
