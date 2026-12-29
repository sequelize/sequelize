import type {
  BelongsToManyAddAssociationMixin,
  BelongsToManyAddAssociationsMixin,
  BelongsToManyCountAssociationsMixin,
  BelongsToManyCreateAssociationMixin,
  BelongsToManyGetAssociationsMixin,
  BelongsToManyHasAssociationMixin,
  BelongsToManyHasAssociationsMixin,
  BelongsToManyRemoveAssociationMixin,
  BelongsToManyRemoveAssociationsMixin,
  BelongsToManySetAssociationsMixin,
  InferAttributes,
  InferCreationAttributes,
  ModelStatic,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { Role, sequelize, UserRole } from '../_setup.js';

export function getRoles() {
  // #region get-associations
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare getRoles: BelongsToManyGetAssociationsMixin<Role>;
  }

  User.belongsToMany(Role, { through: UserRole });
  // #endregion get-associations
}

export function setRoles() {
  // #region set-associations
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare setRoles: BelongsToManySetAssociationsMixin<Role, Role['id']>;
  }

  User.belongsToMany(Role, { through: UserRole });
  // #endregion set-associations
}

export function addRoles() {
  // #region add-associations
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare addRoles: BelongsToManyAddAssociationsMixin<Role, Role['id']>;
  }

  User.belongsToMany(Role, { through: UserRole });
  // #endregion add-associations
}

export function addRole() {
  // #region add-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare addRole: BelongsToManyAddAssociationMixin<Role, Role['id']>;
  }

  User.belongsToMany(Role, { through: UserRole });
  // #endregion add-association
}

export function createRole() {
  // #region create-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare createRole: BelongsToManyCreateAssociationMixin<Role>;
  }

  User.belongsToMany(Role, { through: UserRole });
  // #endregion create-association
}

export function removeRole() {
  // #region remove-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare removeRole: BelongsToManyRemoveAssociationMixin<Role, Role['id']>;
  }

  User.belongsToMany(Role, { through: UserRole });
  // #endregion remove-association
}

export function removeRoles() {
  // #region remove-associations
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare removeRoles: BelongsToManyRemoveAssociationsMixin<Role, Role['id']>;
  }

  User.belongsToMany(Role, { through: UserRole });
  // #endregion remove-associations
}

export function hasRole() {
  // #region has-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare hasRole: BelongsToManyHasAssociationMixin<Role, Role['id']>;
  }

  User.belongsToMany(Role, { through: UserRole });
  // #endregion has-association
}

export function hasRoles() {
  // #region has-associations
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare hasRoles: BelongsToManyHasAssociationsMixin<Role, Role['id']>;
  }

  User.belongsToMany(Role, { through: UserRole });
  // #endregion has-associations
}

export function countRoles() {
  // #region count-associations
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare countRoles: BelongsToManyCountAssociationsMixin<Role>;
  }

  User.belongsToMany(Role, { through: UserRole });
  // #endregion count-associations
}

interface UserProjectAttributes {
  role: string;
}

class Project extends Model<InferAttributes<Project>, InferCreationAttributes<Project>> {
  declare id: number;
  declare UserProject?: NonAttribute<UserProjectAttributes>;
}

class ProjectUser extends Model {
  declare addProject: BelongsToManyAddAssociationMixin<Project, Project['id']>;
  declare addProjects: BelongsToManyAddAssociationsMixin<Project, Project['id']>;
  declare getProjects: BelongsToManyGetAssociationsMixin<Project>;
  declare setProjects: BelongsToManySetAssociationsMixin<Project, Project['id']>;
}

export async function through(User: ModelStatic<ProjectUser>, user: ProjectUser, project: Project) {
  // #region through
  const UserProject = sequelize.define('UserProject', {
    role: DataTypes.STRING,
  });
  User.belongsToMany(Project, { through: UserProject });
  Project.belongsToMany(User, { through: UserProject });
  // through is required!

  await user.addProject(project, { through: { role: 'manager' } });
  // #endregion through
}

export async function addProjects(user: ProjectUser) {
  // #region add-projects
  const project = await Project.create({ id: 11 });
  await user.addProjects([project, 12]);
  // #endregion add-projects
}

export async function throughAttributes(user: ProjectUser, project1: Project, project2: Project) {
  // #region through-attributes
  project1.UserProject = {
    role: 'manager',
  };

  // The default role is 'member', but project1 overrides that.
  await user.setProjects([project1, project2], { through: { role: 'member' } });
  // #endregion through-attributes
}

export async function getProjects(user: ProjectUser) {
  // #region get-projects
  const projects = await user.getProjects();
  const role = projects[0].UserProject?.role; // The role of the user in this project
  // #endregion get-projects
}
