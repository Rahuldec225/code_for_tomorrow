import { userRepository } from './user.repository.js';

export const userService = {
   // Return how many user accounts are stored in the database.
   async countUsers() {
      return { totalUsers: await userRepository.countUsers() };
   },

   // Return every account's public profile fields and the total count.
   async listAllUsers() {
      const users = await userRepository.listAllUsers();
      return { totalUsers: users.length, users };
   },
};
