import { describe, expect, it } from "vite-plus/test"
import { SimulatedClock, createActor } from "xstate"

import { emailAuthMachine } from "#/auth/email-auth.machine.ts"
import { REDIRECT_SECONDS, resetPasswordMachine } from "#/auth/reset-password.machine.ts"

describe("密码重置状态机不变量", () => {
  it("空 token 直接落入 invalidToken，成功后按秒倒计时 3 秒触发一次跳转", () => {
    const emptyActor = createActor(resetPasswordMachine, { input: { hasToken: false } }).start()
    expect(emptyActor.getSnapshot().matches("invalidToken")).toBe(true)
    emptyActor.stop()

    const clock = new SimulatedClock()
    let redirected = 0
    const actor = createActor(
      resetPasswordMachine.provide({
        actions: {
          onRedirect: () => {
            redirected += 1
          },
        },
      }),
      { input: { hasToken: true }, clock },
    ).start()

    expect(actor.getSnapshot().matches("editing")).toBe(true)

    actor.send({ type: "SUBMIT_START" })
    expect(actor.getSnapshot().matches("submitting")).toBe(true)

    actor.send({ type: "FAILED" })
    expect(actor.getSnapshot().matches("editing")).toBe(true)
    expect(actor.getSnapshot().context.failed).toBe(true)

    actor.send({ type: "SUBMIT_START" })
    expect(actor.getSnapshot().context.failed).toBe(false)

    actor.send({ type: "SUCCEEDED" })
    expect(actor.getSnapshot().matches("countdown")).toBe(true)
    expect(actor.getSnapshot().context.remaining).toBe(REDIRECT_SECONDS)

    clock.increment(1000)
    expect(actor.getSnapshot().context.remaining).toBe(2)
    expect(redirected).toBe(0)

    clock.increment(1000)
    expect(actor.getSnapshot().context.remaining).toBe(1)
    expect(redirected).toBe(0)

    clock.increment(1000)
    expect(actor.getSnapshot().matches("redirecting")).toBe(true)
    expect(actor.getSnapshot().status).toBe("done")
    expect(redirected).toBe(1)

    actor.stop()
  })

  it("服务端返回无效 token 时直接切入 invalidToken 且清除普通错误标记", () => {
    const actor = createActor(resetPasswordMachine, { input: { hasToken: true } }).start()
    actor.send({ type: "SUBMIT_START" })
    actor.send({ type: "FAILED" })
    expect(actor.getSnapshot().context.failed).toBe(true)

    actor.send({ type: "SUBMIT_START" })
    actor.send({ type: "INVALID_TOKEN" })
    expect(actor.getSnapshot().matches("invalidToken")).toBe(true)
    expect(actor.getSnapshot().context.failed).toBe(false)
    actor.stop()
  })
})

describe("邮箱认证状态机不变量", () => {
  it("切换登录与找回模式自动清理失败文案与已发送邮箱状态", () => {
    const actor = createActor(emailAuthMachine).start()

    expect(actor.getSnapshot().matches("signIn")).toBe(true)
    actor.send({ type: "FAIL", message: "bad credentials" })
    expect(actor.getSnapshot().context.failure).toBe("bad credentials")

    actor.send({ type: "SWITCH_TO_RECOVERY" })
    expect(actor.getSnapshot().matches({ recovery: "editing" })).toBe(true)
    expect(actor.getSnapshot().context.failure).toBeUndefined()

    actor.send({ type: "RECOVERY_SENT", email: "user@example.com" })
    expect(actor.getSnapshot().matches({ recovery: "sent" })).toBe(true)
    expect(actor.getSnapshot().context.recoveryEmail).toBe("user@example.com")

    actor.send({ type: "SWITCH_TO_SIGN_IN" })
    expect(actor.getSnapshot().matches("signIn")).toBe(true)
    expect(actor.getSnapshot().context.recoveryEmail).toBe("")
    expect(actor.getSnapshot().context.failure).toBeUndefined()
    actor.stop()
  })
})
