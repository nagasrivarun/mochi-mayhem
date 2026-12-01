# Contributing to Mochi Mayhem 🍡

Thank you for your interest in improving Mochi Mayhem! Contributions from developers, designers, testers, and players are welcome.

## Ways to contribute

You can help with:

- Frontend features, visual design, and accessibility
- Multiplayer features and Socket.IO reliability
- Game mechanics, balancing, and Mochi Bot behaviour
- New characters, ingredients, recipes, and festival events
- Mobile responsiveness and browser compatibility
- Bug reports, testing, and documentation

## Before you start

- Use Node.js 22 or 24.
- Install dependencies with `npm install`.
- Run `npm run check` to check JavaScript syntax.
- Run `npm test` to run the automated multiplayer tests.
- Never commit passwords, API keys, tokens, `.env` files, or other secrets.

## Public contributors: fork and open a Pull Request

1. Open the Mochi Mayhem GitHub repository.
2. Click **Fork** to create your own copy.
3. Clone your fork to your computer.
4. Create a branch for your change:

   ```bash
   git switch -c feature/short-description
   ```

5. Install dependencies and make your changes.
6. Run the checks:

   ```bash
   npm install
   npm run check
   npm test
   ```

7. Commit and push your branch:

   ```bash
   git add .
   git commit -m "Describe your change"
   git push -u origin feature/short-description
   ```

8. Open a Pull Request targeting the original repository's `main` branch.
9. Explain what changed, why it is useful, and how you tested it. Add screenshots for UI changes when possible.

## Invited collaborators

If the project owner has granted you repository write access, still create a separate branch and open a Pull Request. Do not push feature work directly to `main`.

## Pull Request checklist

Before requesting review, check that:

- [ ] The change has a clear purpose and focused scope.
- [ ] Existing gameplay and multiplayer behaviour are preserved unless the change intentionally updates them.
- [ ] `npm run check` passes.
- [ ] `npm test` passes.
- [ ] No secrets, local configuration, or generated dependency folders are included.
- [ ] Documentation is updated when behaviour or setup instructions change.
- [ ] UI changes are usable on desktop and mobile.

## Reporting bugs

When opening an issue, include:

- What you expected to happen
- What actually happened
- Steps to reproduce the problem
- Browser and device information
- Relevant screenshots or error messages (remove private information)

## Project decisions and merging

Please discuss large gameplay changes, breaking changes, or major redesigns in an issue before investing significant effort.

Pull Requests are reviewed by the project maintainer. A Pull Request is not automatically accepted; the maintainer may request changes or close it. Only reviewed changes should be merged into the official `main` branch.

Thank you for helping make Mochi Mayhem better! 🍡
