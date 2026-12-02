package com.familytree.service

import com.fasterxml.jackson.annotation.JsonProperty
import com.familytree.config.AccountMailProperties
import com.familytree.config.MailProvider
import com.familytree.exception.EmailDeliveryException
import org.springframework.http.MediaType
import org.springframework.stereotype.Service
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import org.springframework.web.util.HtmlUtils
import java.net.URI

@Service
class EmailApiSender(
    private val emailRestClient: RestClient,
    private val properties: AccountMailProperties,
) {
    fun send(to: String, subject: String, text: String) {
        when (properties.provider) {
            MailProvider.MAILPIT -> post(
                properties.mailpit.sendUrl,
                MailpitMessage(MailpitAddress(properties.from), listOf(MailpitAddress(to)), subject, text),
            )
            MailProvider.BREVO -> post(
                URI.create("https://api.brevo.com/v3/smtp/email"),
                BrevoMessage(
                    BrevoAddress(properties.from), listOf(BrevoAddress(to)), subject, text,
                    "<html><body><pre>${HtmlUtils.htmlEscape(text)}</pre></body></html>",
                ),
                properties.brevo.apiKey,
            )
        }
    }

    private fun post(url: URI, body: Any, apiKey: String? = null) {
        try {
            val request = emailRestClient.post().uri(url)
                .contentType(MediaType.APPLICATION_JSON)
                .accept(MediaType.APPLICATION_JSON)
            if (apiKey != null) request.header("api-key", apiKey)
            request.body(body).retrieve()
                .onStatus({ !it.is2xxSuccessful }) { _, _ -> throw EmailDeliveryException() }
                .toBodilessEntity()
        } catch (_: RestClientException) {
            // Provider responses and transport errors may contain message bodies or credentials.
            throw EmailDeliveryException()
        }
    }
}

private data class MailpitAddress(@get:JsonProperty("Email") val email: String)

private data class MailpitMessage(
    @get:JsonProperty("From") val from: MailpitAddress,
    @get:JsonProperty("To") val to: List<MailpitAddress>,
    @get:JsonProperty("Subject") val subject: String,
    @get:JsonProperty("Text") val text: String,
) {
    override fun toString(): String = "MailpitMessage([REDACTED])"
}

private data class BrevoAddress(val email: String)

private data class BrevoMessage(
    val sender: BrevoAddress,
    val to: List<BrevoAddress>,
    val subject: String,
    val textContent: String,
    val htmlContent: String,
) {
    override fun toString(): String = "BrevoMessage([REDACTED])"
}
