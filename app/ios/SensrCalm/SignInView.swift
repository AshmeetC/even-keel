import SwiftUI
import Observation
import SensorBioSDK

/// Copied from the example app (RegisterFormState.swift): holds routing on the
/// sign-in screen while a register attempt resolves, so a half-created session
/// never flashes the home screen.
@Observable
final class AuthFlow {
    static let shared = AuthFlow()
    private init() {}
    var isRegistering: Bool = false
}

/// The example app's register flow, trimmed: SDK Key -> single-use token
/// (SDKTokenExchange, in-app because this is a hackathon stand-in for a backend)
/// -> `SB_SDK.sdkCredentials` -> `registerUser(userId:)`.
///
/// Differences from the example, on purpose:
/// - the SDK Key is never written to UserDefaults; it is kept in the Keychain
///   only if "Remember on this phone" is on, otherwise only in memory;
/// - no demographics or activation code (this app reads no scores that need them).
@Observable
final class RegisterFormState {
    var sdkKey: String = ""
    var userId: String = ""
    var rememberKey: Bool = true

    var isSubmitting: Bool = false
    var resultMessage: String? = nil
    var resultIsError: Bool = false

    private enum Keys {
        static let userId = "register.userId"
        static let orgId = "register.orgId"
        static let signedInOnce = "register.signedInOnce"
    }

    /// True once this phone has completed a register. Used to decide whether a
    /// `.needsRegistration` deserves an explanation.
    static var hasSignedInBefore: Bool {
        UserDefaults.standard.bool(forKey: Keys.signedInOnce)
    }

    init() {
        userId = UserDefaults.standard.string(forKey: Keys.userId) ?? ""
        if let saved = KeychainStore.readSDKKey() {
            sdkKey = saved
            rememberKey = true
        }
    }

    var canSubmit: Bool {
        !trimmed(sdkKey).isEmpty && !trimmed(userId).isEmpty && !isSubmitting
    }

    @MainActor
    func submit() async {
        isSubmitting = true
        resultMessage = nil
        resultIsError = false
        AuthFlow.shared.isRegistering = true
        defer {
            isSubmitting = false
            AuthFlow.shared.isRegistering = false
        }

        let key = trimmed(sdkKey)
        let user = trimmed(userId)
        UserDefaults.standard.set(user, forKey: Keys.userId)
        if rememberKey {
            KeychainStore.saveSDKKey(key)
        } else {
            KeychainStore.deleteSDKKey()
        }

        // Step 1: mint a fresh single-use token (never cached, never reused).
        let minted: SDKTokenExchange.MintedToken
        do {
            minted = try await SDKTokenExchange.mintToken(sdkKey: key)
        } catch {
            resultIsError = true
            resultMessage = "Couldn't get a sign-in token, so nothing was sent to Sensor Bio. \(error.localizedDescription)"
            return
        }
        UserDefaults.standard.set(minted.organizationId, forKey: Keys.orgId)

        // Step 2: hand the SDK exactly what the exchange returned.
        SB_SDK.sdkCredentials = SB_SDKCredentials(
            organizationId: minted.organizationId,
            sdkToken: minted.sdkToken
        )

        // Step 3: register-or-login.
        do {
            let outcome = try await sensorBio.registerUser(userId: user)
            switch outcome {
            case .success(let session):
                UserDefaults.standard.set(true, forKey: Keys.signedInOnce)
                AppNotices.shared.sessionNotice = nil
                resultMessage = "Signed in as \(session.username)"
                if !rememberKey { sdkKey = "" }
            case .failure(let errorCode):
                resultIsError = true
                resultMessage = errorCode.isEmpty ? "Sign-in failed." : "Sign-in failed: \(errorCode)"
                await rollBackSession()
            @unknown default:
                resultIsError = true
                resultMessage = "Sign-in returned an unknown result."
                await rollBackSession()
            }
        } catch {
            resultIsError = true
            resultMessage = Self.describe(error)
            await rollBackSession()
        }
    }

    /// From the example: a register that fails after creating the account can
    /// leave a published session behind; undo it.
    @MainActor
    private func rollBackSession() async {
        guard sensorBio.session != nil else { return }
        try? await sensorBio.signOut()
    }

    /// From the example: readable copy for SB_AuthError.
    static func describe(_ error: Error) -> String {
        if let authError = error as? SB_AuthError {
            switch authError {
            case .missingAuthToken:      return "Sign-in failed: missing auth token."
            case .unexpectedNilResponse: return "Sign-in failed: empty response from Sensor Bio."
            case .tokenRefreshFailed:    return "Sign-in failed: token refresh failed."
            case .refreshTokenExpired:   return "Your session expired. Sign in again."
            @unknown default:            return String(describing: error)
            }
        }
        return "Sign-in failed: \(error.localizedDescription)"
    }

    private func trimmed(_ value: String) -> String {
        value.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

struct SignInView: View {
    @State private var form = RegisterFormState()
    @State private var notices = AppNotices.shared
    @State private var showKey = false
    @AppStorage("envIsDev") private var envIsDev: Bool = false

    var body: some View {
        Form {
            if let notice = notices.sessionNotice {
                Section {
                    Label(notice, systemImage: "exclamationmark.circle.fill")
                        .foregroundStyle(.orange)
                }
            }

            Section {
                Picker("Server", selection: $envIsDev) {
                    Text("Production").tag(false)
                    Text("Staging").tag(true)
                }
                .pickerStyle(.segmented)
            } header: {
                Text("Environment")
            } footer: {
                Text("Use the environment your SDK Key was created in. A change takes full effect after you quit and reopen the app.")
            }

            Section {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(.orange)
                    Text("Hackathon build: the key is exchanged on the phone. A shipping app gets its token from its own server and never holds the key.")
                        .font(.footnote)
                }
                HStack {
                    Group {
                        if showKey {
                            TextField("SDK Key (sbsk_…)", text: $form.sdkKey)
                        } else {
                            SecureField("SDK Key (sbsk_…)", text: $form.sdkKey)
                        }
                    }
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    Button {
                        showKey.toggle()
                    } label: {
                        Image(systemName: showKey ? "eye.slash" : "eye").foregroundStyle(.secondary)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(showKey ? "Hide key" : "Show key")
                }
                TextField("User ID (any stable name, e.g. team18-alex)", text: $form.userId)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Toggle("Remember key on this phone (Keychain)", isOn: $form.rememberKey)
            } header: {
                Text("Sign in")
            } footer: {
                Text("The first sign-in for a User ID creates that user; later sign-ins with the same ID return to the same data.")
            }

            Section {
                Button {
                    Task { await form.submit() }
                } label: {
                    HStack {
                        Spacer()
                        if form.isSubmitting { ProgressView() } else { Text("Sign in").bold() }
                        Spacer()
                    }
                }
                .disabled(!form.canSubmit)
            }

            if let message = form.resultMessage {
                Section {
                    Label(message, systemImage: form.resultIsError ? "xmark.octagon.fill" : "checkmark.circle.fill")
                        .foregroundStyle(form.resultIsError ? Color.red : Color.green)
                        .textSelection(.enabled)
                }
            }
        }
        .navigationTitle("Sensr Calm")
    }
}
