# Documentation Index

This directory contains comprehensive documentation for the DSI Platform Web Portal.

## 📖 Available Documentation

---

## 👥 For End Users (Non-Technical)

### **[📂 User Documentation Index](./USER_INDEX.md)** - START HERE!

Complete help center for platform users with guides for login, password reset, and troubleshooting.

---

### 1. [How to Sign In](./USER_GUIDE_LOGIN.md) 🔑
**Simple login guide** for everyday users:
- Step-by-step sign-in instructions
- What each button does
- Common login issues and fixes
- Safety tips for protecting your account

**Best for**: First-time users, anyone having login trouble, security basics

---

### 2. [How to Reset Your Password](./USER_GUIDE_PASSWORD_RESET.md) 🔐
**Complete password reset walkthrough** in plain English:
- Two-part reset process explained
- Using verification codes
- Creating strong passwords
- Password requirement details
- What to do if email doesn't arrive

**Best for**: Forgotten passwords, creating new passwords, understanding requirements

---

### 3. [Quick Help Guide](./USER_QUICK_HELP.md) 🚀
**Fast solutions** when you need help immediately:
- Quick fixes for common problems
- Error message meanings
- What to do right now
- Printable reference card

**Best for**: Urgent issues, quick lookups, desktop reference

---

### 4. [Visual Step-by-Step Guide](./USER_VISUAL_GUIDE.md) 📱
**Picture guide** showing exactly what you'll see:
- Screen-by-screen illustrations
- Visual flowcharts
- Button locations and colors
- What symbols mean

**Best for**: Visual learners, seeing what to expect, training others

---

### 5. [Frequently Asked Questions (FAQ)](./USER_FAQ.md) ❓
**40+ common questions answered** in simple language:
- Login questions
- Password questions  
- Email and verification
- Security and safety
- Technical questions (simplified!)
- Account management

**Best for**: Specific questions, learning how things work, detailed explanations

---

### 6. [Troubleshooting Guide](./USER_TROUBLESHOOTING.md) 🔧
**Fix-it-yourself guide** for common issues:
- 10 most common problems
- Step-by-step solutions
- What to try first, second, third
- When to contact support
- How to report problems

**Best for**: When something's broken, error messages, before calling IT

---

## 👩‍💻 For Developers & IT (Technical)

### Authentication & User Management

#### [AUTH_USER_JOURNEY.md](./AUTH_USER_JOURNEY.md) 📘
**Comprehensive authentication documentation** covering:
- Complete login and password reset flows
- Component architecture and relationships
- API function reference
- Route configuration and guards
- State management with Redux
- Security features and best practices
- Error handling strategies
- Troubleshooting guide

**Best for**: Understanding the complete authentication system, onboarding new developers, architectural decisions

---

#### [AUTH_QUICK_REFERENCE.md](./AUTH_QUICK_REFERENCE.md) 🚀
**Quick reference guide** for day-to-day development:
- Common tasks and code snippets
- API function signatures
- Component props reference
- Error code lookup table
- Debugging tips and checklist
- Environment variables
- Best practices summary

**Best for**: Quick lookups during development, adding new auth features, debugging auth issues

---

#### [AUTH_VISUAL_SUMMARY.md](./AUTH_VISUAL_SUMMARY.md) 📊
**Visual diagrams and flowcharts** for understanding the system:
- Component hierarchy diagrams
- Authentication flow charts
- Password reset process flows
- Route guard logic diagrams
- Data flow visualizations
- Token lifecycle illustrations
- State management flows

**Best for**: Visual learners, understanding system architecture, presenting to stakeholders

---

## 🎯 How to Use This Documentation

### For New Developers
1. Start with **AUTH_USER_JOURNEY.md** to understand the full authentication system
2. Bookmark **AUTH_QUICK_REFERENCE.md** for daily development tasks
3. Refer to the flow diagrams in the main documentation for visual understanding

### For Experienced Developers
- Use **AUTH_QUICK_REFERENCE.md** as your primary resource
- Consult **AUTH_USER_JOURNEY.md** for detailed implementation notes and design decisions
- Check the troubleshooting sections when debugging issues

### For Project Managers
- Review the "Overview" and "Authentication Flow" sections in **AUTH_USER_JOURNEY.md**
- Check the flow diagrams for understanding user journeys
- Use the "Testing Checklist" for QA planning

---

## 🔄 Keeping Documentation Updated

When making changes to the authentication system:

1. **Update the comprehensive docs** (`AUTH_USER_JOURNEY.md`) if:
   - Architecture changes (new components, APIs, or flows)
   - Security features are added or modified
   - New error handling is implemented
   - User flows are redesigned

2. **Update the quick reference** (`AUTH_QUICK_REFERENCE.md`) if:
   - API signatures change
   - Component props are added or modified
   - New error codes are introduced
   - Common tasks change

3. **Add version notes** at the bottom of documentation files

---

## 📊 Visual Diagrams

The documentation includes generated diagrams:
- **Authentication Flow Diagram** - Shows the complete login and password reset flows
- **Component Architecture Diagram** - Illustrates the component hierarchy and relationships

These diagrams are referenced in the main documentation files.

---

## 🛠️ Documentation Standards

When adding new documentation:

### Structure
- Use clear, descriptive headings
- Include a table of contents for long documents
- Organize content logically (general → specific)
- Use consistent formatting

### Code Examples
- Provide real, working code snippets
- Include necessary imports
- Add comments for complex logic
- Show both the code and its output

### Diagrams
- Use mermaid syntax for text-based diagrams
- Generate images for complex architecture
- Keep diagrams simple and focused
- Include captions and descriptions

### Writing Style
- Write in clear, concise language
- Use active voice
- Define technical terms
- Provide context for decisions

---

## 📝 Future Documentation Needs

Consider adding documentation for:

- [ ] User Management module
- [ ] Access Management module
- [ ] Knowledge Hub features
- [ ] Model Management workflows
- [ ] API integration guide
- [ ] Deployment procedures
- [ ] Testing strategies
- [ ] Performance optimization

---

## 🤝 Contributing to Documentation

### Before You Start
- Review existing documentation for style and format
- Check if your topic is already covered
- Create an outline before writing

### Writing Process
1. Create a new `.md` file in the `docs/` directory
2. Follow the structure of existing documentation
3. Include code examples and diagrams where helpful
4. Add your document to this README index
5. Update related documentation if your changes affect them

### Review Checklist
- [ ] Content is accurate and up-to-date
- [ ] Code examples are tested and working
- [ ] Diagrams are clear and properly labeled
- [ ] Links to related docs are included
- [ ] Table of contents is added (for long docs)
- [ ] Version and date are noted at bottom

---

## 📞 Contact & Support

For questions about the documentation:
- Review the troubleshooting sections first
- Check related documentation files
- Contact the development team

For issues with the authentication system:
- See the troubleshooting guides in the auth documentation
- Check the error code reference tables
- Review the debugging tips in the quick reference

---

## 📚 External Resources

### AWS Services
- [AWS Amplify Documentation](https://docs.amplify.aws/)
- [AWS Cognito Documentation](https://docs.aws.amazon.com/cognito/)
- [AWS Amplify Auth Category](https://docs.amplify.aws/lib/auth/getting-started/)

### React & Tools
- [React Documentation](https://react.dev/)
- [React Router Documentation](https://reactrouter.com/)
- [Redux Toolkit Documentation](https://redux-toolkit.js.org/)

### Security
- [OWASP Authentication Best Practices](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
- [JWT Best Practices](https://tools.ietf.org/html/rfc8725)

---

**Documentation Index Version**: 1.0  
**Last Updated**: 2025-11-27  
**Maintained By**: Development Team
